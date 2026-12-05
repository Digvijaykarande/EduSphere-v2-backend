import env from "../config/env.js";

/**
 * Cookie attributes.
 *
 * Production: the frontend (Vercel) and the API (Render) live on different
 * sites, so the browser only stores/sends our cookies when they are
 * `SameSite=None; Secure`. With the old `SameSite=Lax` the browser silently
 * dropped the cookies on cross-site fetch() calls: login "worked", but the
 * very next request had no cookie -> 401 -> redirect back to /login.
 *
 * Development (http://localhost): `SameSite=Lax`, not Secure.
 */
const isProd =
  env.NODE_ENV === "production" || /^https:\/\//i.test(env.FRONTEND_URL);

const baseOpts = () => {
  let sameSite = env.COOKIE_SAMESITE || (isProd ? "none" : "lax");
  // SameSite=None is only valid together with Secure.
  const secure = env.COOKIE_SECURE || isProd || sameSite === "none";
  if (sameSite === "none" && !secure) sameSite = "lax";

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
};

/**
 * Set the access + refresh cookies on a response. Names are stable so the
 * Next.js middleware can rely on them.
 */
export function setAuthCookies(res, { accessToken, refreshToken }) {
  if (accessToken) {
    res.cookie("access_token", accessToken, {
      ...baseOpts(),
      maxAge: env.JWT_ACCESS_TTL_MS,
    });
  }
  if (refreshToken) {
    res.cookie("refresh_token", refreshToken, {
      ...baseOpts(),
      maxAge: env.JWT_REFRESH_TTL_MS,
    });
  }
}

export function clearAuthCookies(res) {
  res.cookie("access_token", "", { ...baseOpts(), maxAge: 0 });
  res.cookie("refresh_token", "", { ...baseOpts(), maxAge: 0 });
}
