require("dotenv").config();

const readline = require("node:readline/promises");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../src/models/user");

async function main() {
  const input = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  try {
    const name = (await input.question("Admin name: ")).trim();
    const email = (await input.question("Admin email: ")).trim().toLowerCase();
    const password = await input.question("Admin password: ");
    input.close();

    if (!name || !email || password.length < 8) {
      throw new Error("Enter a name, email, and password of at least 8 characters.");
    }

    await mongoose.connect(process.env.MONGODB_URI);

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new Error("An account with this email already exists.");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await User.create({
      name,
      email,
      passwordHash,
      role: "admin"
    });

    console.log("Admin account created.");
  } finally {
    input.close();
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});