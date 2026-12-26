# VyroTok production and iOS release

The iOS target is a Capacitor shell that loads the deployed VyroTok web app.
TanStack Start server routes and PostgreSQL stay on the server; they cannot run
inside a static iOS bundle.

## Vercel backend

1. Import this repository into Vercel and create a production project.
2. Configure these GitHub Actions repository secrets: `VERCEL_TOKEN`,
   `DATABASE_URL`.
3. Configure these Vercel production environment variables:
   - `DATABASE_URL`: Neon PostgreSQL connection string
   - `BETTER_AUTH_SECRET`: long random secret
   - `BETTER_AUTH_URL`: final HTTPS Vercel domain
   - `VITE_AUTH_ENABLED=true`
   - `GROK_AUTH_ISSUER`, `GROK_AUTH_CLIENT_ID`, `GROK_AUTH_CLIENT_SECRET`:
     production OAuth broker values
4. Configure `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` as GitHub Actions
   secrets (Vercel CLI also reads the linked project metadata after pull).
5. Run **Deploy VyroTok to Vercel** in GitHub Actions. The production build
   applies SQL migrations to the configured PostgreSQL database.

Never commit credentials or signing keys.

## Signed iOS IPA

After deployment, configure these GitHub Actions secrets:

- `CAPACITOR_SERVER_URL`: deployed HTTPS VyroTok URL
- `IOS_CERTIFICATE_P12_BASE64`: base64 Apple Distribution certificate
- `IOS_CERTIFICATE_PASSWORD`: certificate password
- `IOS_PROVISIONING_PROFILE_BASE64`: base64 Ad Hoc provisioning profile
- `IOS_PROVISIONING_PROFILE_NAME`: exact profile name
- `APPLE_TEAM_ID`: Apple Developer Team ID

The certificate and profile must belong to the same Apple Developer team and
match `com.vyrotok.app`. The Ad Hoc profile must include the iPhones/iPads
that will install the build. Run **Build VyroTok iOS IPA**; the signed IPA is
published as the `VyroTok-iOS-IPA` workflow artifact.

An installable device IPA requires valid Apple signing assets. Keep private
signing keys in GitHub secrets, never in the repository.
