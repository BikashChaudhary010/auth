import jwt from "jsonwebtoken";

const getSecret = (name) => {
    const secret = process.env[name];
    if (!secret) {
        throw new Error(`${name} is required`);
    }
    return secret;
};

const generateAccessToken=async(user)=>{
    const token=jwt.sign({username:user.username},getSecret("JWT_ACCESS_SECRET"),{expiresIn:"15min"});
    return token;

}

const generateRefreshToken=async(user)=>{
    const token=jwt.sign({username:user.username},getSecret("JWT_REFRESH_SECRET"),{expiresIn:"7d"});
    return token;

}

const verifyRefreshToken=(token,callback)=>{
    jwt.verify(token,getSecret("JWT_REFRESH_SECRET"),callback);
}

const authenticateToken=async(req,res,next)=>{
    const authorization=req.headers["authorization"];
    if(!authorization || !authorization.startsWith("Bearer ")){
        return res.status(401).json("Invalid token");
    }
    const token=authorization.split(" ")[1];
    if(!token){
        return res.status(401).json("Invalid token");
    }
    jwt.verify(token,getSecret("JWT_ACCESS_SECRET"),async(error,decoded)=>{
        if(error){
            return res.status(403).json("Token Expired");
        }
        next()
    });

}

export {
    generateAccessToken,generateRefreshToken,verifyRefreshToken,authenticateToken
}