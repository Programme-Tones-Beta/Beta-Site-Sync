# Deploy SiteSync from GitHub Actions to Azure

1. In Azure, open App Service `sitesync-tracker-beta-tech-au` in resource group `rg-sitesync-tracker`. Confirm the public site is [beta-tech-sync.cloud](https://beta-tech-sync.cloud/).
2. Create or reuse the dedicated user-assigned managed identity `mi-sitesync-github-deploy`. It was created in Australia East in `rg-sitesync-tracker`.
3. Under the identity's **Federated credentials**, configure GitHub Actions OIDC for `Programme-Tones-Beta/Beta-Site-Sync`, branch `main`. The issuer is `https://token.actions.githubusercontent.com`, the audience is `api://AzureADTokenExchange`, and the immutable subject is `repo:Programme-Tones-Beta@311864988/Beta-Site-Sync@1420773638:ref:refs/heads/main`.
4. In **Access control (IAM)** on the App Service, assign the identity **Website Contributor** at the App Service resource scope.
5. In GitHub **Settings → Secrets and variables → Actions**, add repository secrets `AZURE_CLIENT_ID` (the managed identity's Client ID), `AZURE_TENANT_ID` (the Microsoft Entra tenant ID), and `AZURE_SUBSCRIPTION_ID` (the App Service subscription ID). Add repository variable `AZURE_WEBAPP_NAME` with value `sitesync-tracker-beta-tech-au`.
6. Push changes to `main` or merge a pull request into `main`. GitHub automatically starts [SiteSync customer preview deployment](https://github.com/Programme-Tones-Beta/Beta-Site-Sync/actions/workflows/azure-preview-deploy.yml). The workflow builds the package, signs in to Azure using OIDC, and deploys to the live App Service. Open the run for your commit and verify that **Sign in to Azure with GitHub** and **Deploy customer preview** both succeed. To retry manually, choose **Run workflow** and select `main`.
7. After publishing, open [beta-tech-sync.cloud](https://beta-tech-sync.cloud/) and [www.beta-tech-sync.cloud](https://www.beta-tech-sync.cloud/). Both should load the SiteSync workspace over HTTPS. Use an HTTP GET on [the health endpoint](https://beta-tech-sync.cloud/api/health) and expect `{"status":"ok"}`. Confirm [GitHub Pages](https://programme-tones-beta.github.io/Beta-Site-Sync/) redirects to the custom domain. Keep the current IONOS DNS records.

## DNS and deployment workflow

```mermaid
flowchart LR
    Pages["GitHub Pages URL"] -->|"HTTP 301 redirect"| Apex["beta-tech-sync.cloud"]
    Apex -->|"IONOS A record: 20.211.64.26"| Azure["Azure App Service<br/>sitesync-tracker-beta-tech-au"]
    WWW["www.beta-tech-sync.cloud"] -->|"IONOS CNAME: sitesync-tracker-beta-tech-au.azurewebsites.net"| Azure
    Azure -->|"HTTP 302 redirect"| Workspace["SiteSync workspace<br/>/workspace/index.html"]
    Main["Push or merge to main"] -->|"Starts automatically"| Actions["GitHub Actions"]
    Actions -->|"OIDC sign-in and deployment"| Azure
```

IONOS DNS directs the apex and `www` hostnames to Azure App Service. GitHub Pages redirects visitors to the apex over HTTPS. A push to `main`, including a merged pull request, automatically starts GitHub Actions. The workflow uses OIDC to deploy the application to Azure.

## Verification on 11 December 2026

[Run #4](https://github.com/Programme-Tones-Beta/Beta-Site-Sync/actions/runs/48708510208), the first push-triggered deployment from `main`, succeeded. The `www` workspace returned HTTP 200 and the health endpoint returned `{"status":"ok"}`.

[Run #3](https://github.com/Programme-Tones-Beta/Beta-Site-Sync/actions/runs/48705596770) passed the build, Azure sign-in, and deployment. Both public hostnames, the health endpoint, and the GitHub Pages redirect passed. A separate request to the Android preview APK URL returned HTTP 404 after the deployment. The workflow's Android build succeeded.

The Android app is in Google Play closed testing, as confirmed by the project owner. The website preview APK URL is separate from that testing track.
