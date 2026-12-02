import { DataTypes } from "sequelize";

const createUserModel=(sequelize)=>{
 const User=sequelize.define("User",{
    id:{
        type:DataTypes.INTEGER,
        autoIncrement:true,
        primaryKey:true
    },
    username:{
        type:DataTypes.STRING,
        allowNull:false,
        unique:true
    },
    email:{
        type:DataTypes.STRING,
        allowNull:false,
        unique:true,
        validate:{isEmail:true}
    },
    password:{
        type:DataTypes.STRING,
        allowNull:false
    },
    refereshToken:{
        type:DataTypes.TEXT,
        allowNull:true,
    },
    resetOtpHash:{
        type:DataTypes.STRING,
        allowNull:true,
    },
    resetOtpCiphertext:{
        type:DataTypes.TEXT,
        allowNull:true,
    },
    resetOtpExpiresAt:{
        type:DataTypes.DATE,
        allowNull:true,
    },
    resetOtpAttempts:{
        type:DataTypes.INTEGER,
        allowNull:false,
        defaultValue:0,
    }
 });
 return User;
}

export default createUserModel;