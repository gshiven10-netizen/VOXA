export type Role = 'MEMBER' | 'LISTENER' | 'THERAPIST' | 'ADMIN';

export interface UserProfile {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  bio?: string | null;
  city?: string | null;
  country: string;
  preferredLanguage: string;
  preferredTopics: string[];
  notificationPrefs?: Record<string, boolean> | null;
  anonymousName?: string | null;
  allowAnonymousMatching: boolean;
}

export interface ListenerProfile {
  id: string;
  userId: string;
  isApproved: boolean;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  bio: string;
  topics: string[];
  languages: string[];
  isOnline: boolean;
  isAcceptingCalls: boolean;
  maxCallDurationMins: number;
  totalSessions: number;
  ratingSum: number;
  ratingCount: number;
  guidelinesAcceptedAt?: string | null;
}

export interface ProfessionalProfile {
  id: string;
  userId: string;
  isVerified: boolean;
  verificationStatus: 'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'CORRECTION_REQUIRED';
  title: string;
  professionalBio: string;
  specializations: string[];
  languages: string[];
  licenseNumber?: string | null;
  councilName?: string | null;
  experienceYears: number;
  consultationFee: number;
  currency: string;
  sessionDurationMins: number;
  ratingSum: number;
  ratingCount: number;
  totalConsultations: number;
  isAcceptingBookings: boolean;
  credentials?: ProfessionalCredential[];
}

export interface ProfessionalCredential {
  id: string;
  documentType: string;
  documentName: string;
  fileUrl: string;
  status: string;
  rejectionReason?: string | null;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  voxaId?: string | null;
  email: string;
  role: Role;
  profile?: UserProfile;
  listenerProfile?: Pick<ListenerProfile, 'id' | 'approvalStatus' | 'isOnline' | 'isAcceptingCalls'> | null;
  professionalProfile?: Pick<ProfessionalProfile, 'id' | 'verificationStatus' | 'isAcceptingBookings'> | null;
}

export interface SupportCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  iconName: string;
  categoryType: 'PEER' | 'COMMUNITY' | 'CLINICAL';
  isActive: boolean;
  sortOrder: number;
}

export interface PersonCard {
  id: string;
  userId: string;
  displayName: string;
  anonymousName?: string | null;
  role: Role;
  bio: string;
  topics: string[];
  languages: string[];
  isOnline: boolean;
  isAcceptingCalls: boolean;
  isApproved?: boolean;
  isVerified?: boolean;
  city?: string | null;
  rating: number | null;
  ratingCount: number;
  totalSessions: number;
  sessionDurationMins: number;
  price: number | null;
  currency: string;
  experienceYears?: number;
  title?: string;
  specializations?: string[];
}

export interface AnonymousPeerSummary {
  alias: string;
  completedCalls: number;
  experienceLabel: string;
  averageRating: number | null;
  ratingCount: number;
  topTags: string[];
  badges?: string[];
  likes: string[];
  sharedLikes?: string[];
  icebreaker?: string;
  language: string;
}

export interface CallSession {
  id: string;
  sessionNumber: string;
  sessionType: 'PEER_SUPPORT' | 'PROFESSIONAL_CONSULTATION' | 'COMMUNITY_VOICE';
  status: 'REQUESTED' | 'PENDING_ACCEPTANCE' | 'ACCEPTED' | 'CONNECTING' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'DECLINED' | 'NO_SHOW' | 'FAILED';
  memberId: string;
  hostId: string;
  startedAt?: string | null;
  endedAt?: string | null;
  durationSeconds: number;
  callRoomToken?: string | null;
  createdAt: string;
  updatedAt?: string;
  member?: { id: string; profile?: Partial<UserProfile> | null };
  host?: { id: string; profile?: Partial<UserProfile> | null };
  category?: SupportCategory | null;
}

export interface Booking {
  id: string;
  bookingNumber: string;
  scheduledAt: string;
  durationMins: number;
  price: number;
  currency: string;
  status: 'PENDING' | 'CONFIRMED' | 'RESCHEDULED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
  notes?: string | null;
  member?: { id: string; profile?: Partial<UserProfile> | null };
  professionalProfile?: {
    id: string;
    title: string;
    user: { id: string; profile?: Partial<UserProfile> | null };
  };
  payment?: Payment | null;
  callSession?: CallSession | null;
  category?: SupportCategory | null;
  slotId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Payment {
  id: string;
  paymentNumber: string;
  amount: number;
  currency: string;
  status: 'PENDING' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  provider: 'RAZORPAY' | 'STRIPE' | 'DEMO_PAY';
  createdAt: string;
  isDemo?: boolean;
  booking?: {
    id: string;
    bookingNumber: string;
    scheduledAt: string;
    professionalProfile?: { title: string; user: { profile?: { displayName?: string } | null } } | null;
  } | null;
  refunds?: Refund[];
}

export interface Refund {
  id: string;
  amount: number;
  currency: string;
  reason: string;
  status: 'REQUESTED' | 'PROCESSING' | 'COMPLETED' | 'REJECTED';
  createdAt: string;
  processedAt?: string | null;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface SupportResource {
  id: string;
  title: string;
  organization: string;
  helplineNumber: string;
  websiteUrl?: string | null;
  description: string;
  isCrisisService: boolean;
  operatingHours: string;
}

export interface SessionFeedback {
  id: string;
  rating: number;
  tags: string[];
  reviewText?: string | null;
  createdAt: string;
  author?: { profile?: { displayName?: string; anonymousName?: string | null } | null };
}

export interface Paginated<T> {
  items: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}
