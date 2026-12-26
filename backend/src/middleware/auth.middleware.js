
import jwt from "jsonwebtoken";
import { prisma } from "../config/prisma.js";

export function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Authentication token required",
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
    };

    next();
  } catch (error) {
    if (error && error.name === "TokenExpiredError") {
      return res.status(401).json({
        error: "Token expired",
        code: "TOKEN_EXPIRED",
      });
    }

    return res.status(401).json({
      error: "Invalid or expired token",
      code: "INVALID_TOKEN",
    });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: "You do not have permission to access this resource",
      });
    }

    next();
  };
}

/**
 * Admin authorization that re-checks the user's role against the database, so
 * role changes/demotions take effect immediately rather than relying on the
 * (potentially stale) role claim inside the JWT.
 */
export async function requireAdminDb(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user?.id },
      select: { id: true, role: true },
    });

    if (!user) {
      return res.status(401).json({ error: "Account no longer exists" });
    }

    if (user.role !== "admin") {
      return res.status(403).json({ error: "Admin access required" });
    }

    // Refresh the request's role to the DB value.
    req.user.role = user.role;
    next();
  } catch (error) {
    console.error("requireAdminDb error:", error.message);
    return res.status(500).json({ error: "Authorization check failed" });
  }
}
