import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import passport from './config/passport.js';
import flash from 'connect-flash';
import dotenv from 'dotenv';
import path from 'path';
import { ensureAuth, setLoginState } from './middlewares/auth.js';
import { fileURLToPath } from 'url';

import connectDB from './config/db.js';
import authRouter from './routes/user/authRouter.js';
import userRouter from './routes/user/userRouter.js';
import adminRouter from './routes/admin/adminRouter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

connectDB();

const app = express();

app.set('trust proxy', 1);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private"
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ── Session middlewares built ONCE at startup, not per-request ──
const mainSessionMiddleware = session({
  name: 'zfocus.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({
    mongoUrl: process.env.MONGO_URI,
    collectionName: 'sessions',
  }),
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24,
  },
});

const adminSessionMiddleware = session({
  name: 'admin.sid',
  secret: process.env.SESSION_SECRET + '_admin',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({
    mongoUrl: process.env.MONGO_URI,
    collectionName: 'adminSessions',
  }),
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24,
  },
});

// Route main session to everything except /admin
app.use((req, res, next) => {
  if (req.path.startsWith('/admin')) {
    return next();
  }
  mainSessionMiddleware(req, res, next);
});

// Admin session only for /admin
app.use('/admin', adminSessionMiddleware);

// Passport middleware (ORDER MATTERS — after session)
app.use(passport.initialize());
app.use(passport.session());

app.use(flash());

// Flash + locals globals
app.use((req, res, next) => {
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.user = req.user || null;
  next();
});

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(setLoginState);
app.use('/', authRouter);
app.use('/', userRouter);
app.use('/admin', adminRouter);

app.listen(3000, () => {
  console.log('Server running on http://localhost:3000');
});