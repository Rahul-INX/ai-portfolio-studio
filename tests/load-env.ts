import { config } from "dotenv";

config({ path: ".env.local" });

// Prisma 7 requires a driver adapter even when unit tests never connect.
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/portfolio_test";
