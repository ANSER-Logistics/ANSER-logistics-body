import { DEMO_ACCOUNT, demoEnabled } from "@/server/demo";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  const demo = demoEnabled() ? { email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password } : null;
  return <LoginForm demo={demo} />;
}
