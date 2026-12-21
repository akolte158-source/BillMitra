import billMitraLogo from "../../assets/logo/billmitra-logo.png";

export default function AuthPage({
  activePage,
  setupRequired,
  authMessage,
  error,
  busy,
  onSubmit,
  onOpenAuthPage,
  onOpenSignIn,
}) {
  const title = activePage === "Register" ? "Create your account"
    : activePage === "Forgot Password" ? "Reset your password"
      : activePage === "Resend Verification" ? "Verify your email"
        : activePage === "Reset Password" ? "Choose a new password"
          : activePage === "Verify Email" ? "Verify your email"
            : setupRequired ? "Create your business workspace" : "Welcome back";
  const description = activePage === "Register" ? "Create your BillMitra account."
    : activePage === "Forgot Password" ? "We’ll send a reset link if a verified account matches your email."
      : activePage === "Resend Verification" ? "Request another email verification link."
        : activePage === "Reset Password" ? "Choose a new password for your account."
          : activePage === "Verify Email" ? "Checking your email verification link…"
            : setupRequired ? "Set up your business and owner account to get started."
              : "Sign in to securely access your business workspace.";

  return (
    <section className="panel auth-card">
      <div className="auth-brand">
        <img className="brand-logo" src={billMitraLogo} alt="" />
        <div><b>BillMitra</b><small>by KOLTE GROUP</small></div>
      </div>
      <h1>{title}</h1>
      <p>{description}</p>
      {authMessage && <div className="auth-success" role="status">{authMessage}</div>}
      <form className="auth-form" onSubmit={onSubmit}>
        {activePage === "Verify Email" ? <div className="auth-pending">Your verification status will be confirmed shortly.</div>
          : activePage === "Register" ? <>
            <label>Full Name<input name="fullName" autoComplete="name" minLength={2} maxLength={120} required /></label>
            <label>Email Address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /><small>Use at least 12 characters (maximum 72 characters for bcrypt).</small></label>
            <label>Confirm Password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
          </> : activePage === "Forgot Password" || activePage === "Resend Verification" ? <>
            <label>Email Address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          </> : activePage === "Reset Password" ? <>
            <label>New Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
            <label>Confirm New Password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
          </> : setupRequired ? <>
            <label>Business name<input name="businessName" autoComplete="organization" required /></label>
            <label>First store name<input name="storeName" required /></label>
            <label>Owner name<input name="name" autoComplete="name" required /></label>
            <label>Email Address<input name="email" type="email" autoComplete="email" required /></label>
            <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} required /><small>Use at least 12 characters. Save this password securely.</small></label>
          </> : activePage === "Sign in" ? <>
            <label>Email Address<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
            <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
            <div className="auth-options">
              <label className="remember-option"><input name="rememberMe" type="checkbox" /> Remember me</label>
              <button className="auth-link" type="button" onClick={() => onOpenAuthPage("Forgot Password")}>Forgot Password?</button>
            </div>
          </> : null}
        {error && <div className="form-error" role="alert">{error}</div>}
        {activePage !== "Verify Email" && <button className="primary" type="submit" disabled={busy}>
          {busy ? "Please wait…" : activePage === "Register" ? "Create Account"
            : activePage === "Forgot Password" ? "Send Reset Link"
              : activePage === "Resend Verification" ? "Send Verification Link"
                : activePage === "Reset Password" ? "Save New Password"
                  : setupRequired ? "Create workspace" : "Sign In"}
        </button>}
      </form>
      {activePage === "Sign in" && !setupRequired && <>
        <p className="auth-switch">New to BillMitra? <button className="auth-link" onClick={() => onOpenAuthPage("Register")}>Create New Account</button></p>
        <p className="auth-switch"><button className="auth-link" onClick={() => onOpenAuthPage("Resend Verification")}>Resend verification email</button></p>
      </>}
      {activePage === "Register" && <p className="auth-switch">Already registered? <button className="auth-link" onClick={onOpenSignIn}>Sign In</button></p>}
      {["Forgot Password", "Resend Verification", "Reset Password"].includes(activePage) &&
        <p className="auth-switch"><button className="auth-link" onClick={onOpenSignIn}>Back to Sign In</button></p>}
    </section>
  );
}
