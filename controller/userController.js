import { User } from "../db/dbconnection.js";
import { Op } from "sequelize";
import bcryptjs from "bcryptjs";
import jwt from "jsonwebtoken"
import crypto from "crypto";
import nodemailer from "nodemailer";
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from "./auth/auth.js";
import { hashOtp, prepareResetOtp } from "./resetOtp.js";

const resetSecret = () => {
  if (!process.env.RESET_OTP_SECRET && process.env.NODE_ENV === "production") {
    throw new Error("RESET_OTP_SECRET is required in production");
  }
  return process.env.RESET_OTP_SECRET || "change-this-reset-secret";
};

const sendResetOtpEmail = async (email, otp, expiresAt) => {
  const required = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(`SMTP configuration missing: ${missing.join(", ")}`);
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  const info = await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject: "Your password reset code",
    text: `Your password reset code is ${otp}. It expires in ${Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 60000))} minutes.`,
  });

  return nodemailer.getTestMessageUrl(info);
};

export const registerController = async (req, res) => {
  const username = req.body.username?.trim();
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;

  if (!username || !email || typeof password !== "string" || password.length < 8) {
    return res.status(400).json("Name, valid email, and a password of at least 8 characters are required");
  }

  try {
    const existUser = await User.findOne({
      where: {
        [Op.or]: [{ username }, { email }],
      },
    });
    if (existUser) {
      return res.status(409).json("An account already exists with that name or email");
    }

    const hashedPass = await bcryptjs.hash(password, 10);
    await User.create({ username, email, password: hashedPass });
    return res.status(201).json({
      message: "Account created",
      userData: { username, email },
    });
  } catch (error) {
    console.error("Registration failed:", error);
    return res.status(500).json("Unable to create account");
  }
};

export const loginController = async (req, res) => {
  const { username, password, email } = req.body;
  try {
    const exist = email
      ? await User.findOne({ where: { email: email.trim().toLowerCase() } })
      : await User.findOne({ where: { username } });
    if (exist != null) {
      const isValid = await bcryptjs.compare(password, exist.password);
      if (!isValid) {
        return res.status(401).json("Credential invalid");
      }
      const accessToken= await generateAccessToken(exist.dataValues);
      const refereshToken=await generateRefreshToken(exist.dataValues);
      await exist.update({refereshToken:refereshToken})

      res.cookie("refereshToken",refereshToken,{httpOnly:true,secure:false,sameSite:"lax"});
      return res.status(200).json({
        message:"user loged in",
        userData:{
          username:exist.dataValues.username,
          accessToken:accessToken,
          refereshToken:refereshToken
        }
      });
    }else{
      return res.status(404).json("User is not exist");
    }
  } catch (e) {
    console.log("Internal Error");
    res.status(500).json("Internal Error");
  }
};
export const  refreshController=async(req,res)=>{
  const refreshToken=req.cookies.refereshToken
  //console.log(refreshToken)
  try{
    if(!refreshToken){
      return res.status(403).json("token is empty");
    }
    const user=await User.findOne({where:{refereshToken:refreshToken}});
    //console.log("ddddddddddd",user)
    verifyRefreshToken(refreshToken,async(error,decoded)=>{
      if(error){
        return res.status(403).json("Invalid token");
      }
      const token=await generateAccessToken(user.dataValues);
      return res.status(200).json({accessToken:token});

    })

  }catch(e){
    return res.status(500).json("Intrnal Error");
  }

}

export const logoutController=async(req,res)=>{
  const refreshToken=req.cookies.refereshToken;
  if(!refreshToken){
    return res.status(403).json("token is empty");
  }
  const user=await User.findOne({where:{refereshToken:refreshToken}});
  if(user!=null){
    user.update({refereshToken:null})
  }
  res.clearCookie("refereshToken")
  return res.status(200).json("logout successfully");

}

export const profileController=async(req,res)=>{
    return res.json("Dashboard");
}

export const forgotPasswordController = async (req, res) => {
  const email = req.body.email?.trim().toLowerCase();

  if (!email) {
    return res.status(400).json("Email is required");
  }

  try {
    let previewUrl = null;
    const ttlMinutes = Number(process.env.RESET_OTP_TTL_MINUTES || 10);
    const resetCode = await User.sequelize.transaction(async (transaction) => {
      const user = await User.findOne({
        where: { email },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!user) {
        return { registered: false };
      }

      const prepared = prepareResetOtp(user, email, resetSecret(), ttlMinutes);
      if (prepared.updates) {
        await user.update(prepared.updates, { transaction });
      }
      return { registered: true, otp: prepared.otp, expiresAt: prepared.expiresAt };
    });

    if (!resetCode.registered) {
      return res.status(200).json({
        registered: false,
        message: "This email is not registered. Please enter the email address you used to create your account.",
      });
    }

    previewUrl = await sendResetOtpEmail(email, resetCode.otp, resetCode.expiresAt);
    return res.status(200).json({
      registered: true,
      message: "A reset code has been sent to your registered email address.",
      ...(previewUrl ? { previewUrl } : {}),
    });
  } catch (error) {
    console.error("Unable to send password reset OTP:", error);
    return res.status(503).json("Email service is unavailable");
  }
};

const findUserWithValidResetOtp = async (email, otp) => {
  const user = await User.findOne({ where: { email } });
  if (!user || !user.resetOtpHash || !user.resetOtpExpiresAt) {
    return { error: { status: 400, message: "Reset code is invalid or expired" } };
  }

  if (new Date(user.resetOtpExpiresAt).getTime() < Date.now()) {
    await user.update({
      resetOtpHash: null,
      resetOtpCiphertext: null,
      resetOtpExpiresAt: null,
      resetOtpAttempts: 0,
    });
    return { error: { status: 400, message: "Reset code is invalid or expired" } };
  }

  if (user.resetOtpAttempts >= 5) {
    await user.update({
      resetOtpHash: null,
      resetOtpCiphertext: null,
      resetOtpExpiresAt: null,
      resetOtpAttempts: 0,
    });
    return { error: { status: 429, message: "Too many invalid attempts" } };
  }

  const suppliedHash = Buffer.from(hashOtp(email, otp, resetSecret()), "hex");
  const storedHash = Buffer.from(user.resetOtpHash, "hex");
  if (storedHash.length !== suppliedHash.length ||
    !crypto.timingSafeEqual(storedHash, suppliedHash)) {
    await user.update({ resetOtpAttempts: user.resetOtpAttempts + 1 });
    return { error: { status: 400, message: "Reset code is invalid" } };
  }

  return { user };
};

export const verifyResetOtpController = async (req, res) => {
  const email = req.body.email?.trim().toLowerCase();
  const otp = String(req.body.otp || "").trim();

  if (!email || !/^\d{6}$/.test(otp)) {
    return res.status(400).json("Email and a 6-digit reset code are required");
  }

  try {
    const result = await findUserWithValidResetOtp(email, otp);
    if (result.error) {
      return res.status(result.error.status).json(result.error.message);
    }
    return res.status(200).json({ message: "OTP verified" });
  } catch (error) {
    console.error("OTP verification failed:", error);
    return res.status(500).json("Unable to verify reset code");
  }
};

export const resetPasswordController = async (req, res) => {
  const email = req.body.email?.trim().toLowerCase();
  const otp = String(req.body.otp || "").trim();
  const password = req.body.password;

  if (!email || !/^\d{6}$/.test(otp) || !password || password.length < 8) {
    return res.status(400).json("Email, a 6-digit OTP, and a password of at least 8 characters are required");
  }

  try {
    const result = await findUserWithValidResetOtp(email, otp);
    if (result.error) {
      return res.status(result.error.status).json(result.error.message);
    }

    await result.user.update({
      password: await bcryptjs.hash(password, 10),
      refereshToken: null,
      resetOtpHash: null,
      resetOtpCiphertext: null,
      resetOtpExpiresAt: null,
      resetOtpAttempts: 0,
    });

    return res.status(200).json("Password reset successfully");
  } catch (error) {
    console.error("Password reset failed:", error);
    return res.status(500).json("Unable to reset password");
  }
};
