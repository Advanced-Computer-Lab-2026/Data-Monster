const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const coordinatorRoutes = require('./routes/coordinatorRoutes');
const advisorRoutes = require('./routes/advisorRoutes');
const scheduleRoutes = require('./routes/scheduleRoutes');
const preferenceRoutes = require('./routes/preferenceRoutes');
const calendarRoutes = require('./routes/calendarRoutes');
const faqRoutes = require('./routes/faqRoutes');
const chatRoutes = require('./routes/chatRoutes');
const { seedDemoQuestions } = require('./controllers/faqController');
const { startAdvisingDeadlineReminders } = require('./services/advisingDeadlineReminders');
const { stripeWebhook } = require('./controllers/extraHoursPaymentController');
const { csrfProtection, generalRateLimit, securityHeaders } = require('./middleware/requestProtection');

dotenv.config();
connectDB().then(() => { startAdvisingDeadlineReminders(); seedDemoQuestions(); });

const app = express();

const allowedOrigins = new Set([
  'http://localhost:5001',
  'http://127.0.0.1:5001',
  process.env.CLIENT_URL,
  ...(process.env.CORS_ORIGINS || '').split(',')
].map((origin) => String(origin || '').trim().replace(/\/$/, '')).filter(Boolean));

app.disable('x-powered-by');
app.use(securityHeaders);
app.use(generalRateLimit);
app.use(csrfProtection);

app.get('/test', (req, res) => res.send('Server is alive!'));

app.use(cors({
  origin(origin, callback) {
    // Allow non-browser clients that do not send an Origin header.
    callback(null, !origin || allowedOrigins.has(origin.replace(/\/$/, '')));
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization'],
  optionsSuccessStatus: 204
}));
// Stripe signature checks require the untouched request body.
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), stripeWebhook);
app.use(express.json({ limit: '2mb' }));
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/coordinator', coordinatorRoutes);
app.use('/api/preferences', preferenceRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/advisor', advisorRoutes);
app.use('/api/advising', advisorRoutes);
app.use('/api/faq', faqRoutes);
app.use('/api/chat', chatRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
