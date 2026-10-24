export type Role = "owner" | "director" | "admin" | "teacher";

export type Me = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  middle_name: string;
  full_name: string;
  phone: string;
  role: Role;
  role_label: string;
  must_change_password: boolean;
};

export type Paginated<T> = { count: number; next: string | null; previous: string | null; results: T[] };

export type StaffUser = Me & {
  is_active: boolean;
  otp_expires_at: string | null;
  otp_expired: boolean;
  is_locked: boolean;
  last_login: string | null;
  created_at: string;
  created_by_name: string | null;
  assignments: string[];
  one_time_password?: string;
};

export type LicenseState = "active" | "grace" | "expired" | "blocked" | "not_started";

export type OrgInfo = {
  name: string;
  slug: string;
  license_state: LicenseState;
  license_state_label: string;
  license_end: string;
  logo: string | null;
  color_primary: string;
  color_secondary: string;
};

export type Organization = {
  id: number;
  name: string;
  slug: string;
  domain: string;
  is_active: boolean;
  license_start: string;
  license_end: string;
  license_state: LicenseState;
  license_state_label: string;
  max_students: number;
  max_admins: number;
  max_devices: number;
  storage_quota_mb: number;
  phone: string;
  address: string;
  notes: string;
  color_primary: string;
  color_secondary: string;
  logo_url: string | null;
  created_at: string;
  stats?: { students: number; classes: number; teachers: number; admins: number; last_login: string | null; storage_bytes?: number; devices?: number } | null;
  director?: { id: number; username: string; full_name: string; is_active: boolean; must_change_password: boolean; is_locked: boolean } | null;
  director_one_time_password?: string;
};

export type SchoolClass = {
  id: number;
  grade: number | null;
  letter: string;
  name: string;
  academic_year: string;
  is_archived: boolean;
  students_count: number;
  subjects_count: number;
  subjects_with_teacher: number;
  rooms: number[];
  room_names: string[];
};

export type Student = {
  id: number;
  last_name: string;
  first_name: string;
  middle_name: string;
  full_name: string;
  school_class: number;
  class_name: string;
  phone: string;
  gender: "" | "m" | "f";
  is_archived: boolean;
  certificates?: { id: number; subject_name: string; label: string; percent: number; valid_until: string | null }[];
};

export type Certificate = {
  id: number;
  student: number;
  student_name: string;
  class_id: number;
  class_name: string;
  subject: number;
  subject_name: string;
  name: string;
  level: string;
  label: string;
  percent: number;
  valid_until: string | null;
  note: string;
  created_at: string;
};

export type Room = {
  id: number;
  name: string;
  desks: number;
  seats_per_desk: number;
  capacity: number;
  classes: number[];
  class_names: string[];
  is_archived: boolean;
};

export type Seating = {
  rooms: {
    id: number;
    name: string;
    desks: number;
    seats_per_desk: number;
    classes: string[];
    seats: { desk: number; seat: number; place: number; student: { id: number; full_name: string; class_name: string; gender: "" | "m" | "f" } }[];
  }[];
  total: number;
  seated: number;
  unseated: number;
  same_class_pairs?: number;
  plan: SeatingPlanRow[];
  classes: { id: number; name: string; students: number; rooms: string[] }[];
};

export type SeatingPlanRow = { room: number; classes: number[] };

export type Subject = { id: number; name: string; is_archived: boolean };

export type ClassSubject = {
  id: number;
  school_class: number;
  class_name: string;
  subject: number;
  subject_name: string;
  kind: "mandatory" | "main";
  kind_label: string;
  question_count: number;
  points_per_question: string;
  order: number;
  teacher: number | null;
  teacher_name: string | null;
};

export type Dashboard = {
  latest_results: { id: number; title: string; exam_date: string; total: number; scanned: number; avg_percent: number }[];
  organization: string;
  license_end: string;
  license_state: LicenseState;
  students: number;
  max_students: number;
  classes: number;
  classes_without_subjects: number;
  subject_links_without_teacher: number;
  teachers: number;
  admins: number;
  max_admins: number;
  subjects: number;
  class_progress: { id: number; name: string; students: number; subjects: number; subjects_with_teacher: number }[];
};

export type MyClass = {
  id: number;
  name: string;
  academic_year: string;
  subjects: string[];
  students_count: number;
};

export type MyClassDetail = {
  id: number;
  name: string;
  academic_year: string;
  subjects: string[];
  students: { id: number; full_name: string }[];
};

export type Assignment = {
  id: number;
  class_id: number;
  class_name: string;
  subject: string;
  kind: "mandatory" | "main";
  kind_label: string;
  question_count: number;
  students_count: number;
};

export type ImportRow = {
  row: number;
  last_name: string;
  first_name: string;
  middle_name: string;
  class_name: string;
  phone: string;
  gender: "" | "m" | "f";
  school_class: number | null;
  errors: string[];
  duplicate: boolean;
};

export type AuditEntry = {
  id: number;
  user_label: string;
  action: string;
  object_type: string;
  object_label: string;
  details: Record<string, unknown>;
  ip: string | null;
  created_at: string;
};

export type SupportInfo = { email: string; phone: string; telegram: string; telegram_url: string };

export type PlatformSettings = {
  support_email: string;
  support_phone: string;
  support_telegram: string;
  updated_at: string;
  bot_username: string;
  bot_configured: boolean;
  lead_telegram_linked: boolean;
};

// ---------------------------------------------------------------- Ochiq sayt (BLOK TEST)
export type LandingItem = { title: string; text: string };
export type LandingPlan = { name: string; months: number; note: string; highlight: boolean };
export type LandingPricing = {
  currency: string;
  setup_fee: number;
  setup_note: string;
  monthly: number;
  upfront_discount: number;
  limit_note: string;
  plans: LandingPlan[];
  includes: string[];
  promo_enabled: boolean;
  promo_title: string;
  promo_percent: number;
  promo_text: string;
};
export type Landing = {
  hero: { badge: string; title: string; subtitle: string; cta: string; cta2: string };
  stats: { value: string; label: string }[];
  problems: LandingItem[];
  features: (LandingItem & { icon: string })[];
  subjects: { icon: string; title: string; items: string[] }[];
  steps: LandingItem[];
  roles: LandingItem[];
  pricing: LandingPricing;
  faq: { q: string; a: string }[];
  cta: { title: string; text: string };
  seo: { title: string; description: string };
};
export type LandingSection = keyof Landing;
export type PublicLanding = {
  landing: Landing;
  contacts: { email: string; phone: string; telegram: string; telegram_url: string };
  bot_username: string;
};
export type OwnerLanding = { landing: Landing; defaults: Landing; icons: string[]; customized: LandingSection[] };
export type LeadStatus = "new" | "contacted" | "won" | "lost";
export type Lead = {
  id: number;
  name: string;
  organization: string;
  phone: string;
  students: number | null;
  message: string;
  status: LeadStatus;
  status_label: string;
  note: string;
  created_at: string;
};

// ---------------------------------------------------------------- Imtihonlar (2-bosqich)
export type TaskStatus = "not_started" | "in_progress" | "ready" | "returned" | "finalized";
export type VariantLevel = "" | "easy" | "medium" | "hard";

export type VariantSummary = {
  id: number;
  number: number;
  level: VariantLevel;
  /** Oddiy savollar soni (bazada) */
  questions: number;
  students: number;
  /** Oddiy savollardan kamida shuncha kerak (matn bo'lsa — kamroq) */
  needed: number;
  complete: boolean;
  short_passages: number[];
  big_take: boolean;
  passages: { id: number; take: number; questions: number }[];
};

export type TestTask = {
  id: number;
  exam_id: number;
  class_id: number;
  class_name: string;
  subject: string;
  kind: "mandatory" | "main";
  question_count: number;
  points_per_question: string;
  teacher: { id: number; full_name: string } | null;
  status: TaskStatus;
  percent: number;
  problems: ("no_variants" | "questions" | "too_many" | "no_students" | "assign")[];
  students: number;
  assigned: number;
  finalized_at: string | null;
  reopen_note: string;
  /** Shu sinfda mavjud kitobchalar va skanerlangan natijalar (qayta yuborilganda o'chadi) */
  booklets?: number;
  results?: number;
  variants: VariantSummary[];
};

export type TaskDetail = TestTask & { exam: ExamRef; can_edit: boolean; can_reopen: boolean };

export type Assignments = {
  can_edit: boolean;
  variants: { id: number; number: number; level: VariantLevel }[];
  students: { id: number; full_name: string; variant: number | null }[];
};

export type ExamRef = { id: number; title: string; exam_date: string; deadline: string; is_archived?: boolean };

export type MyTask = TestTask & { exam: ExamRef };

export type Exam = {
  id: number;
  title: string;
  exam_date: string;
  deadline: string;
  academic_year: string;
  is_archived: boolean;
  created_at: string;
  classes: { id: number; name: string }[];
  tasks_total: number;
  tasks_ready: number;
  percent: number;
  tasks?: TestTask[];
  print?: PrintState[];
};

export type Question = {
  id: number;
  order: number;
  text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct: "A" | "B" | "C" | "D";
  passage?: number | null;
};

/** Matnli topshiriq (Reading): matn va unga biriktirilgan savollar */
export type Passage = { id: number; order: number; title: string; text: string; take: number; questions: Question[] };

export type VariantDetail = {
  id: number;
  number: number;
  level: VariantLevel;
  can_edit: boolean;
  task: { id: number; class_name: string; subject: string; question_count: number; exam_title: string };
  questions: Question[];
  passages: Passage[];
};

// ---------------------------------------------------------------- Chop etish (3-bosqich)
export type PrintState = {
  class_id: number;
  tasks: number;
  finalized: number;
  students: number;
  booklets: number;
  ready: boolean;
  missing: number;
  stale: number;
};

export type PrintBooklet = {
  number: string;
  student: string;
  class_name: string;
  gender: "" | "m" | "f";
  seat: { room: string; desk: number; seat: number; place: number } | null;
  total: number;
  sections: {
    subject: string;
    kind: string;
    variant: number;
    points: string;
    start: number;
    items: { n: number; text: string; options: string[]; passage?: { title: string; text: string; from: number; to: number } }[];
    /** Sertifikatli fan — titulda chizib qo'yiladi (DTM kabi) */
    certificate?: { label: string; percent: number } | null;
  }[];
};

export type PrintData = {
  organization: string;
  logo: string | null;
  color_primary: string;
  color_secondary: string;
  exam: { id: number; title: string; exam_date: string };
  class_name: string;
  /** Natija boti (QR muqovada); bot ulanmagan bo'lsa bo'sh */
  bot_username: string;
  booklets: PrintBooklet[];
};

// ---------------------------------------------------------------- Skanerlash va natijalar
export type ResultSection = {
  start: number;
  subject: string;
  points: string;
  total: number;
  scanned_correct: number;
  adjust: number;
  correct: number;
  score: string;
  bonus?: string;
  certificate?: { label: string; percent: number };
  /** Natija varaqasi uchun: qo'lda qo'shilgan/ayirilgan to'g'ri javoblar sababi */
  adjust_reason?: string;
};

export type ResultSummary = {
  id: number;
  score: string;
  max_score: string;
  correct: number;
  status: "ok";
  sections: ResultSection[];
  scanned_at: string;
  edited: boolean;
  bonus: string;
};

export type ResultEditItem = {
  id: number;
  kind: "answer" | "adjust" | "reviewed";
  question: number | null;
  section: number | null;
  old: string;
  new: string;
  reason: string;
  user: string | null;
  created_at: string;
};

export type ResultDetail = ResultSummary & {
  number: string;
  student: { id: number; full_name: string; class_name: string; class_id: number };
  exam: { id: number; title: string; exam_date: string };
  answers: string[];
  scanned: string[];
  key: string[];
  adjust: Record<string, number>;
  image: string | null;
  scanned_by: string | null;
  edits: ResultEditItem[];
};

export type ExamResults = {
  exam: { id: number; title: string; exam_date: string; published_at: string | null };
  rows: {
    number: string;
    student: { id: number; full_name: string };
    class_id: number;
    class_name: string;
    total: number;
    result: ResultSummary | null;
  }[];
  total: number;
  scanned: number;
};

export type QuestionStat = {
  id: number;
  subject: string;
  variant: number;
  number: number;
  text: string;
  options: string[];
  correct: string;
  attempts: number;
  right: number;
  blank: number;
  multi: number;
  choices: Record<string, number>;
  percent: number;
};

export type ExamAnalytics = {
  summary: { total: number; scanned: number; avg_score: number; median_score: number; max_score: number; min_score: number; avg_percent: number };
  distribution: number[];
  classes: { id: number; name: string; students: number; scanned: number; avg_score: number; avg_percent: number; max_score: number }[];
  subjects: { subject: string; students: number; avg_correct: number; questions: number; avg_score: number; percent: number }[];
  questions: QuestionStat[];
};

export type ResultSheetData = Record<
  string,
  { answers: string[]; key: string[]; score: string; max_score: string; correct: number; sections: ResultSection[]; image: string | null }
>;

export type MyResultItem = {
  task_id: number;
  subject: string;
  class_name: string;
  exam: { id: number; title: string; exam_date: string };
  students: number;
  scanned: number;
  avg_percent: number;
};

export type TaskResults = {
  task: { id: number; subject: string; class_name: string; question_count: number; points: string; exam: { id: number; title: string; exam_date: string } };
  summary: { students: number; scanned: number; avg_percent: number; best_percent: number };
  distribution: number[];
  rows: { student: string; number: string; variant: number; total: number; result: { correct: number; score: string; adjust: number; status: string } | null }[];
  questions: QuestionStat[];
};
