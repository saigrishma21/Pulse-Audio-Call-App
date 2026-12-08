import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { randomInt, randomUUID } from "crypto";
import db from "./database";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

const sessions = new Map<string, number>();

function authenticate(req: any, res: any, next: any) {
  const token = req.headers.authorization?.replace("Bearer ", "");

  if (!token || !sessions.has(token)) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  req.userId = sessions.get(token);
  next();
}

// Health check
app.get("/", (_req, res) => {
  res.json({
    message: "Pulse Audio Call API is running!",
    status: "success"
  });
});

// Request OTP
app.post("/auth/otp/request", (req, res) => {
  const { phone } = req.body;

  if (!phone) {
    return res.status(400).json({ message: "Phone number required" });
  }

  const otp = randomInt(100000, 1000000).toString();
  const expiry = Date.now() + 5 * 60 * 1000;

  db.prepare(`
    INSERT INTO users (phone, otp, otp_expiry)
    VALUES (?, ?, ?)
    ON CONFLICT(phone) DO UPDATE SET
      otp = excluded.otp,
      otp_expiry = excluded.otp_expiry
  `).run(phone, otp, expiry);

  const user = db.prepare(
    "SELECT id FROM users WHERE phone = ?"
  ).get(phone) as { id: number };

  db.prepare(`
    INSERT OR IGNORE INTO wallets (user_id, balance)
    VALUES (?, 0)
  `).run(user.id);

  res.json({
    message: "OTP sent successfully",
    ...(process.env.NODE_ENV !== "production" && { dev_otp: otp })
  });
});

// Verify OTP
app.post("/auth/otp/verify", (req, res) => {
  const { phone, code } = req.body;

  const user = db.prepare(`
    SELECT id, otp, otp_expiry
    FROM users WHERE phone = ?
  `).get(phone) as {
    id: number;
    otp: string | null;
    otp_expiry: number | null;
  } | undefined;

  if (!user || user.otp !== code) {
    return res.status(401).json({ message: "Invalid OTP" });
  }

  if (!user.otp_expiry || Date.now() > user.otp_expiry) {
    return res.status(401).json({ message: "OTP expired" });
  }

  db.prepare(`
    UPDATE users SET otp = NULL, otp_expiry = NULL
    WHERE id = ?
  `).run(user.id);

  const token = randomUUID();
  sessions.set(token, user.id);

  res.json({
    message: "Login successful",
    token,
    user_id: user.id
  });
});

// Get wallet
app.get("/wallet", authenticate, (req: any, res) => {
  const wallet = db.prepare(
    "SELECT balance FROM wallets WHERE user_id = ?"
  ).get(req.userId) as { balance: number };

  res.json({
    balance: wallet.balance,
    currency: "INR"
  });
});

// Mock wallet top-up
app.post("/wallet/topups", authenticate, (req: any, res) => {
  const { amount } = req.body;

  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 10000
  ) {
    return res.status(400).json({ message: "Invalid amount" });
  }

  db.prepare(`
    UPDATE wallets SET balance = balance + ?
    WHERE user_id = ?
  `).run(amount, req.userId);

  const wallet = db.prepare(
    "SELECT balance FROM wallets WHERE user_id = ?"
  ).get(req.userId) as { balance: number };

  res.json({
    message: "Top-up successful",
    balance: wallet.balance
  });
});

// Get available listeners
app.get("/listeners", authenticate, (_req, res) => {
  const listeners = db.prepare(
    "SELECT id, name FROM listeners"
  ).all();

  res.json({ listeners });
});

// Start audio call
app.post("/calls/start", authenticate, (req: any, res) => {
  const { listener_id } = req.body;

  const listener = db.prepare(
    "SELECT id FROM listeners WHERE id = ?"
  ).get(listener_id);

  if (!listener) {
    return res.status(404).json({ message: "Listener not found" });
  }

  const existingCall = db.prepare(`
    SELECT id FROM calls
    WHERE user_id = ? AND status = 'active'
  `).get(req.userId);

  if (existingCall) {
    return res.status(409).json({
      message: "You already have an active call"
    });
  }

  const startTransaction = db.transaction(() => {
    const wallet = db.prepare(
      "SELECT balance FROM wallets WHERE user_id = ?"
    ).get(req.userId) as { balance: number };

    if (wallet.balance < 1) {
      return null;
    }

    // Charge the first started minute immediately.
    db.prepare(`
      UPDATE wallets SET balance = balance - 1
      WHERE user_id = ?
    `).run(req.userId);

    const result = db.prepare(`
      INSERT INTO calls (
        user_id, listener_id, start_time, charged_minutes, status
      )
      VALUES (?, ?, ?, 1, 'active')
    `).run(req.userId, listener_id, Date.now());

    return result.lastInsertRowid;
  });

  const callId = startTransaction();

  if (!callId) {
    return res.status(402).json({
      message: "Insufficient wallet balance. Please top up."
    });
  }

  res.json({
    message: "Call started",
    call_id: callId,
    rate_per_minute: 1,
    currency: "INR"
  });
});

// Heartbeat and minute billing
app.post("/calls/:id/heartbeat", authenticate, (req: any, res) => {
  const callId = Number(req.params.id);

  const heartbeatTransaction = db.transaction(() => {
    const call = db.prepare(`
      SELECT * FROM calls
      WHERE id = ? AND user_id = ?
    `).get(callId, req.userId) as {
      id: number;
      start_time: number;
      charged_minutes: number;
      status: string;
    } | undefined;

    if (!call) {
      return { error: "Call not found" };
    }

    if (call.status !== "active") {
      return { ended: true, message: "Call already ended" };
    }

    const elapsed = Date.now() - call.start_time;
    const requiredMinutes = Math.max(1, Math.ceil(elapsed / 60000));

    let charged = call.charged_minutes;

    const wallet = db.prepare(
      "SELECT balance FROM wallets WHERE user_id = ?"
    ).get(req.userId) as { balance: number };

    let balance = wallet.balance;

    // Only charge minutes not previously charged.
    // The transaction prevents duplicate heartbeat charges.
    while (charged < requiredMinutes && balance >= 1) {
      balance -= 1;
      charged += 1;
    }

    db.prepare(`
      UPDATE wallets SET balance = ?
      WHERE user_id = ?
    `).run(balance, req.userId);

    const cannotContinue =
      charged < requiredMinutes && balance < 1;

    if (cannotContinue) {
      db.prepare(`
        UPDATE calls
        SET charged_minutes = ?, status = 'ended', end_time = ?
        WHERE id = ?
      `).run(charged, Date.now(), callId);

      return {
        ended: true,
        message: "Call ended due to insufficient balance",
        charged_minutes: charged,
        balance
      };
    }

    db.prepare(`
      UPDATE calls SET charged_minutes = ?
      WHERE id = ?
    `).run(charged, callId);

    return {
      ended: false,
      charged_minutes: charged,
      balance
    };
  });

  const result = heartbeatTransaction();

  if ("error" in result) {
    return res.status(404).json({ message: result.error });
  }

  res.json(result);
});

// End call
app.post("/calls/:id/end", authenticate, (req: any, res) => {
  const callId = Number(req.params.id);

  const result = db.prepare(`
    UPDATE calls
    SET status = 'ended', end_time = ?
    WHERE id = ? AND user_id = ? AND status = 'active'
  `).run(Date.now(), callId, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({
      message: "Active call not found"
    });
  }

  res.json({
    message: "Call ended successfully"
  });
});

// Call history
app.get("/calls/history", authenticate, (req: any, res) => {
  const calls = db.prepare(`
    SELECT c.id, l.name AS listener,
           c.start_time, c.end_time,
           c.status, c.charged_minutes
    FROM calls c
    JOIN listeners l ON c.listener_id = l.id
    WHERE c.user_id = ?
    ORDER BY c.id DESC
  `).all(req.userId);

  res.json({ calls });
});

const PORT = 5000;

app.listen(PORT, () => {
  console.log(`Pulse server running at http://localhost:${PORT}`);
});