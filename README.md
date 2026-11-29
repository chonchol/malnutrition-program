# Malnutrition & Mental Health Program Management System

A comprehensive web application for managing malnutrition and Mental Health programs, built with Next.js. This system helps healthcare professionals track patient assessments, generate reports, and manage patient data efficiently.

## Features

### 🔐 Authentication & User Management

- Secure user registration and login
- Profile management and session handling
- Role-based access control (Admin/User)

### 👥 Patient Management

- Add and manage patient records
- Advanced patient search functionality
- Bulk patient operations (import/export)
- Patient history tracking
- Data export capabilities (CSV)

### 🤖 AI Assistant

- **Location**: `/dashboard/chat`
- **Features**: Intelligent chatbot for patient data queries and general health advice
- **Database Queries**: Supports specific questions like:
  - "How many patients are in the database?"
  - "Show me patients aged 5-10 years"
  - "What are the mental health statistics?"
  - "Get assessments from [camp name]"
  - "Show recent assessments"
- **General Chat**: Answers general questions about malnutrition, nutrition, and healthcare

### 📊 Assessment & Monitoring

- Comprehensive malnutrition assessment tools
- Historical assessment data tracking
- Progress monitoring and analytics

### 📈 Dashboard & Reporting

- Interactive dashboard with key metrics
- Data visualization with charts
- Comprehensive reporting system
- Exportable reports for stakeholders

### 🔄 Offline Support

- Installable PWA with cached app pages and static assets
- Assessment forms, saved assessments, history, charts, reports, and Excel export work from device storage
- Local assessment data and drafts are encrypted in IndexedDB using the account password
- Pending assessments sync in the background while the app is open and connectivity returns; sync requests are idempotent
- Devices download all assessment records the signed-in account is permitted to see

#### Offline setup and limitations

- Deploy over HTTPS (or use `localhost` during development), open the app online, sign in, and let the initial assessment sync finish before relying on offline access.
- Offline sign-in uses the same account email and password. Passwords and session tokens are not stored in the offline vault.
- Install the PWA from the browser for field use. Browsers can still clear or evict local storage; device/browser data loss also removes unsynced entries.
- Sync currently treats assessments as append-only records. AI chat, account creation, and other server-only functions still require connectivity.
- Offline role permissions come from the last successful sign-in; account or role changes cannot reach a disconnected device until it reconnects.
- Before upgrading from a version that used the old unencrypted global offline queue, sync those pending entries while still online. The new encrypted vault deliberately does not claim unattributed legacy entries for a user.
- Local data is encrypted at rest in browser storage, but this does not replace device encryption, screen lock, access controls, or an approved clinical-data security review.

### 🤖 AI Assistant

- Intelligent chatbot for querying patient data
- Natural language questions about assessments and statistics
- Real-time database queries using Google Gemini AI
- Get insights on malnutrition trends, mental health stats, and patient demographics

### 🎨 User Experience

- Modern, responsive design
- Dark/Light theme toggle
- Intuitive admin sidebar navigation
- Mobile-friendly interface

### 🛠️ Technical Features

- RESTful API endpoints
- Real-time data updates
- Secure authentication system
- Optimized performance with Next.js

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Frontend:** React, JavaScript
- **Styling:** CSS Modules, PostCSS
- **Database:** MongoDB (via Mongoose)
- **Authentication:** JWT-based auth
- **AI:** Google Generative AI (Gemini)
- **Linting:** ESLint
- **Build Tool:** Next.js built-in

## Getting Started

### Prerequisites

- Node.js 18.x or later
- npm, yarn, pnpm, or bun
- MongoDB database

### Installation

1. Clone the repository:

```bash
git clone <repository-url>
cd malnutrition-program
```

2. Install dependencies:

```bash
npm install
# or
yarn install
# or
pnpm install
```

3. Set up environment variables:
   Create a `.env.local` file in the root directory with:

```env
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
NEXTAUTH_SECRET=your_nextauth_secret
NEXTAUTH_URL=http://localhost:3000
GOOGLE_API_KEY=your_google_ai_api_key
```

**Note:** To get a Google AI API key, visit [Google AI Studio](https://makersuite.google.com/app/apikey) and create a free API key.

4. Run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

5. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Project Structure

```
├── app/                 # Next.js app directory
│   ├── api/             # API routes
│   │   ├── auth/        # Authentication endpoints
│   │   └── patients/    # Patient management endpoints
│   ├── auth/            # Authentication pages
│   ├── dashboard/       # Dashboard pages
│   └── patients/        # Patient management pages
├── components/          # Reusable React components
├── lib/                 # Utility libraries
│   ├── auth.js          # Authentication utilities
│   ├── db.js            # Database connection
│   ├── offlineVault.js  # Encrypted local assessment store
│   └── assessmentSync.js # Assessment upload/download sync
├── models/              # Database models
├── public/              # Static assets
└── store/               # State management
```

## API Endpoints

### Authentication

- `POST /api/auth/login` - User login
- `POST /api/auth/register` - User registration
- `GET /api/auth/me` - Get current user info

### Patients

- `GET /api/patients` - Get all patients
- `POST /api/patients` - Create new patient
- `GET /api/patients/search` - Search patients
- `POST /api/patients/bulk` - Bulk operations
- `GET /api/patients/sync` - Incremental, permission-scoped assessment download
- `GET /api/patients/export` - Export patient data
- `GET /api/patients/[id]/history` - Get patient history

### AI Chat

- `POST /api/chat` - Send message to AI assistant for patient data queries

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Support

For support, email chonchol57@gmail.com or create an issue in this repository.
