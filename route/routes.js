import { Router } from "express";
import { registerController,loginController,refreshController,logoutController,profileController,forgotPasswordController,verifyResetOtpController,resetPasswordController} from "../controller/userController.js";
import { authenticateToken } from "../controller/auth/auth.js";


const router=Router();


// router.get("/",(req,res)=>{
//     return res.json("Hello world");

router.post("/register",registerController);
router.post("/login",loginController);
router.post("/refreshtoken",refreshController);
router.post("/logout",logoutController);
router.post("/forgot-password",forgotPasswordController);
router.post("/verify-reset-otp",verifyResetOtpController);
router.post("/reset-password",resetPasswordController);
router.post("/profile",authenticateToken,profileController);


export default router;