import CoachPlatformRedirect from '@/components/coach/CoachPlatformRedirect';

/** Legacy door — Coach Platform is the only coach desk. */
export default function CoachSignupPage() {
  return <CoachPlatformRedirect to="/signup" />;
}