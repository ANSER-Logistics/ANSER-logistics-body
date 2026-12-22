// Fixed demo login shown as a quick-fill button on the sign-in page.
export const DEMO_ACCOUNT = {
  firstName: "Demo",
  lastName: "User",
  email: "demo@anser.dev",
  password: "demo1234",
};

export function demoEnabled() {
  return process.env.ENABLE_STARTUP_SEED === "true";
}

export function blockedDemo(email: string) {
  return !demoEnabled() && email.trim().toLowerCase() === DEMO_ACCOUNT.email;
}
