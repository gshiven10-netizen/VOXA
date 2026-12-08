import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { AppLayout } from '@/components/layout/AppLayout';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { PageLoader } from '@/components/ui';

// Public
const HomePage = lazy(() => import('@/pages/public/Home'));
const HowItWorksPage = lazy(() => import('@/pages/public/HowItWorks'));
const AboutPage = lazy(() => import('@/pages/public/About'));
const ExplorePage = lazy(() => import('@/pages/public/Explore'));
const ProfessionalServicesPage = lazy(() => import('@/pages/public/ProfessionalServices'));
const SafetyPage = lazy(() => import('@/pages/public/Safety'));
const CrisisSupportPage = lazy(() => import('@/pages/public/CrisisSupport'));
const FaqPage = lazy(() => import('@/pages/public/Faq'));
const ContactPage = lazy(() => import('@/pages/public/Contact'));
const TermsPage = lazy(() => import('@/pages/public/Terms'));
const PrivacyPage = lazy(() => import('@/pages/public/Privacy'));
const GuidelinesPage = lazy(() => import('@/pages/public/Guidelines'));
const LoginPage = lazy(() => import('@/pages/public/Login'));
const RegisterPage = lazy(() => import('@/pages/public/Register'));
const ForgotPasswordPage = lazy(() => import('@/pages/public/ForgotPassword'));
const ResetPasswordPage = lazy(() => import('@/pages/public/ResetPassword'));
const InstallAppPage = lazy(() => import('@/pages/public/InstallApp'));

// Member
const DashboardPage = lazy(() => import('@/pages/app/Dashboard'));
const ChooseConversationPage = lazy(() => import('@/pages/app/ChooseConversation'));
const ListenerDiscoveryPage = lazy(() => import('@/pages/app/ListenerDiscovery'));
const ProfessionalDiscoveryPage = lazy(() => import('@/pages/app/ProfessionalDiscovery'));
const ListenerProfilePage = lazy(() => import('@/pages/app/ListenerProfile'));
const ProfessionalProfilePage = lazy(() => import('@/pages/app/ProfessionalProfile'));
const MatchingQueuePage = lazy(() => import('@/pages/app/MatchingQueue'));
const SessionFeedbackPage = lazy(() => import('@/pages/app/SessionFeedback'));
const HistoryPage = lazy(() => import('@/pages/app/History'));
const BookingsPage = lazy(() => import('@/pages/app/Bookings'));
const NotificationsPage = lazy(() => import('@/pages/app/Notifications'));
const PaymentsPage = lazy(() => import('@/pages/app/Payments'));
const SettingsPage = lazy(() => import('@/pages/app/Settings'));
const ContactsPage = lazy(() => import('@/pages/app/Contacts'));
const AudioCirclesPage = lazy(() => import('@/pages/app/AudioCircles'));
const RandomTalkPage = lazy(() => import('@/pages/app/RandomTalk'));
const AiCompanionPage = lazy(() => import('@/pages/app/AiCompanion'));
const HelpPage = lazy(() => import('@/pages/app/Help'));

// Listener
const ListenerDashboardPage = lazy(() => import('@/pages/app/listener/Dashboard'));
const ListenerProfileSetupPage = lazy(() => import('@/pages/app/listener/ProfileSetup'));
const ListenerAvailabilityPage = lazy(() => import('@/pages/app/listener/Availability'));
const ListenerRequestsPage = lazy(() => import('@/pages/app/listener/Requests'));
const ListenerSessionsPage = lazy(() => import('@/pages/app/listener/Sessions'));
const ListenerGuidelinesPage = lazy(() => import('@/pages/app/listener/Guidelines'));

// Professional
const ProDashboardPage = lazy(() => import('@/pages/app/professional/Dashboard'));
const ProVerificationPage = lazy(() => import('@/pages/app/professional/Verification'));
const ProProfileEditorPage = lazy(() => import('@/pages/app/professional/ProfileEditor'));
const ProCalendarPage = lazy(() => import('@/pages/app/professional/Calendar'));
const ProBookingsPage = lazy(() => import('@/pages/app/professional/Bookings'));
const ProEarningsPage = lazy(() => import('@/pages/app/professional/Earnings'));
const ProConsultationRoomPage = lazy(() => import('@/pages/app/professional/ConsultationRoom'));

// Admin
const AdminOverviewPage = lazy(() => import('@/pages/app/admin/Overview'));
const AdminUsersPage = lazy(() => import('@/pages/app/admin/Users'));
const AdminListenersPage = lazy(() => import('@/pages/app/admin/Listeners'));
const AdminProfessionalsPage = lazy(() => import('@/pages/app/admin/Professionals'));
const AdminSessionsPage = lazy(() => import('@/pages/app/admin/Sessions'));
const AdminReportsPage = lazy(() => import('@/pages/app/admin/Reports'));
const AdminPaymentsPage = lazy(() => import('@/pages/app/admin/Payments'));
const AdminAnalyticsPage = lazy(() => import('@/pages/app/admin/Analytics'));
const AdminAuditLogsPage = lazy(() => import('@/pages/app/admin/AuditLogs'));

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/professionals" element={<ProfessionalServicesPage />} />
          <Route path="/safety" element={<SafetyPage />} />
          <Route path="/crisis-support" element={<CrisisSupportPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/community-guidelines" element={<GuidelinesPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/install" element={<InstallAppPage />} />
        </Route>

        {/* Authenticated app */}
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/onboarding" element={<ChooseConversationPage />} />
          <Route path="/choose-conversation" element={<ChooseConversationPage />} />
          <Route path="/explore/listeners" element={<ListenerDiscoveryPage />} />
          <Route path="/explore/professionals" element={<ProfessionalDiscoveryPage />} />
          <Route path="/listeners/:id" element={<ListenerProfilePage />} />
          <Route path="/professionals/:id" element={<ProfessionalProfilePage />} />
          <Route path="/matching" element={<MatchingQueuePage />} />
          <Route path="/sessions/:id/feedback" element={<SessionFeedbackPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/bookings" element={<BookingsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/random" element={<RandomTalkPage />} />
          <Route path="/circles" element={<AudioCirclesPage />} />
          <Route path="/ai-companion" element={<AiCompanionPage />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/payments" element={<PaymentsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/help" element={<HelpPage />} />

          {/* Listener */}
          <Route
            path="/listener/*"
            element={
              <ProtectedRoute roles={['LISTENER', 'ADMIN']}>
                <ListenerRoutes />
              </ProtectedRoute>
            }
          />

          {/* Professional */}
          <Route
            path="/pro/*"
            element={
              <ProtectedRoute roles={['THERAPIST', 'ADMIN']}>
                <ProfessionalRoutes />
              </ProtectedRoute>
            }
          />

          {/* Admin */}
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute roles={['ADMIN']}>
                <AdminRoutes />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

function ListenerRoutes() {
  return (
    <Routes>
      <Route index element={<ListenerDashboardPage />} />
      <Route path="profile" element={<ListenerProfileSetupPage />} />
      <Route path="availability" element={<ListenerAvailabilityPage />} />
      <Route path="requests" element={<ListenerRequestsPage />} />
      <Route path="sessions" element={<ListenerSessionsPage />} />
      <Route path="guidelines" element={<ListenerGuidelinesPage />} />
      <Route path="*" element={<Navigate to="/listener" replace />} />
    </Routes>
  );
}

function ProfessionalRoutes() {
  return (
    <Routes>
      <Route index element={<ProDashboardPage />} />
      <Route path="verification" element={<ProVerificationPage />} />
      <Route path="profile" element={<ProProfileEditorPage />} />
      <Route path="calendar" element={<ProCalendarPage />} />
      <Route path="bookings" element={<ProBookingsPage />} />
      <Route path="room/:bookingId" element={<ProConsultationRoomPage />} />
      <Route path="earnings" element={<ProEarningsPage />} />
      <Route path="*" element={<Navigate to="/pro" replace />} />
    </Routes>
  );
}

function AdminRoutes() {
  return (
    <Routes>
      <Route index element={<AdminOverviewPage />} />
      <Route path="users" element={<AdminUsersPage />} />
      <Route path="listeners" element={<AdminListenersPage />} />
      <Route path="professionals" element={<AdminProfessionalsPage />} />
      <Route path="sessions" element={<AdminSessionsPage />} />
      <Route path="reports" element={<AdminReportsPage />} />
      <Route path="payments" element={<AdminPaymentsPage />} />
      <Route path="analytics" element={<AdminAnalyticsPage />} />
      <Route path="audit-logs" element={<AdminAuditLogsPage />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
