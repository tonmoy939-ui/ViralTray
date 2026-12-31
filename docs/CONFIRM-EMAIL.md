# ViralTray email confirmation

Leave email confirmation off until a working custom email sender is connected. The frontend supports both settings:

- **Off:** signing up with email returns a session and continues to the new-user onboarding page.
- **On:** [login.html](../login.html) shows **Check your inbox**, with resend, use-a-different-email and back-to-sign-in actions. Signing in before confirmation shows the same screen.
- The email link opens [confirmed.html](../confirmed.html), which continues to the workspace or offers a new link if the old one expired.

Both pages use the existing ViralTray site password gate. Google and X sign-in are unchanged.

## Turn it on later

1. **Prepare Resend.** Create a [Resend](https://resend.com/) account, add your sending domain under **Domains**, add the DNS records Resend gives you, and wait until the domain is verified. Then create an API key under **API Keys**. Without a verified domain, Resend cannot send to general users.
2. **Connect Resend SMTP.** In [Supabase Auth SMTP settings](https://supabase.com/dashboard/project/pxgnntwyxljkbicybdhc/auth/smtp) (**Auth > SMTP settings**), enable custom SMTP and enter:
   - Sender email: for example, the address beginning with `no-reply@` on your verified domain.
   - Sender name: `ViralTray`
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: your Resend API key (enter it only in Supabase, never in this repository).
   - Save the changes.
3. **Allow the confirmation page.** Open [Supabase URL Configuration](https://supabase.com/dashboard/project/pxgnntwyxljkbicybdhc/auth/url-configuration) (**Auth > URL Configuration**). Add [the confirmation page](https://tonmoy939-ui.github.io/ViralTray/confirmed.html) to **Redirect URLs**:

   ```text
   https://tonmoy939-ui.github.io/ViralTray/confirmed.html
   ```

   Keep the existing Google and X redirect URLs. Make sure **Site URL** is the ViralTray site. If you later move to your own domain, add that domain's `confirmed.html` too.
4. **Raise the email rate limit.** Open [Supabase rate limits](https://supabase.com/dashboard/project/pxgnntwyxljkbicybdhc/auth/rate-limits) (**Auth > Rate Limits**). Raise the emails-per-hour limit, for example to 100, staying within your Resend plan (the free plan allows 100 emails per day). Save.
5. **Enable confirmation.** Open [Supabase sign-in providers](https://supabase.com/dashboard/project/pxgnntwyxljkbicybdhc/auth/providers) (**Auth > Providers > Email**), turn **Confirm email** on, and save.
6. **Test.** Sign up with a new email address you control, unlock the site password gate if asked, open the confirmation email, and check that the page says **Email confirmed, you're in**. Then test signing out and signing back in.

If users cannot receive emails, turn **Confirm email** off again while fixing SMTP. This restores immediate email sign-up.
