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
const { startAdvisingDeadlineReminders } = require('./services/advisingDeadlineReminders');
const { stripeWebhook } = require('./controllers/extraHoursPaymentController');

dotenv.config();
connectDB().then(() => startAdvisingDeadlineReminders());

const app = express();

app.get('/test', (req, res) => res.send('Server is alive!'));

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(cors());
// Stripe signature checks require the untouched request body.
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), stripeWebhook);
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/coordinator', coordinatorRoutes);
app.use('/api/preferences', preferenceRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/advisor', advisorRoutes);
app.use('/api/advising', advisorRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
