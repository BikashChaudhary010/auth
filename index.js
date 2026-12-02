import "dotenv/config";
import express from "express";
import cookie from "cookie-parser"
import { dbConnection } from "./db/dbconnection.js";
import router from "./route/routes.js";


const app=express();
app.use(express.json());
app.use(cookie())
app.use(express.static("public"));
app.use("/api",router);

const requiredEnvironment = ["DB_NAME", "DB_USER", "DB_PASSWORD", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"];
const missingEnvironment = requiredEnvironment.filter((name) => !process.env[name]);
if (missingEnvironment.length) {
    throw new Error(`Missing required environment variables: ${missingEnvironment.join(", ")}`);
}

dbConnection(process.env.DB_NAME,process.env.DB_USER,process.env.DB_PASSWORD,process.env.DB_HOST || "localhost")
app.listen(Number(process.env.PORT) || 8081,()=>{
    console.log(`Server is running at port ${Number(process.env.PORT) || 8081}`)
})