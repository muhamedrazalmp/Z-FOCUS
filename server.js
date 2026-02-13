import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import passport from './config/passport.js';
import flash from 'connect-flash';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { ensureAuth, setLoginState , } from './middlewares/auth.js';

import connectDB from './config/db.js';
import authRouter from './routes/authRouter.js';
import userRouter from './routes/userRouter.js';
import adminRouter from './routes/admin/adminRouter.js';


connectDB();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

//  Trust proxy (important if behind proxy or using secure cookies)
app.set('trust proxy', 1);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));


//  Session config
app.use(
  session({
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
      maxAge: 1000 * 60 * 60 * 24, // 1 day
    },
  })
);

//  Passport middleware (ORDER MATTERS)
app.use(passport.initialize());
app.use(passport.session());

app.use(flash());

// Flash globals
app.use((req, res, next) => {
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.user = req.user || null;
  next();
});

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));



app.use(setLoginState)
app.use('/', authRouter);
app.use('/', userRouter);
app.use('/admin',adminRouter);

app.listen(3000, () => {
  console.log(' Server running on http://localhost:3000');
});
