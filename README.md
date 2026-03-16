# Obsidian Fellow Extension 📅

**Obsidian Fellow** is a privacy-first, read-only calendar integration for Obsidian. It is a refined fork of the original Full Calendar plugin, optimized for speed, meeting management, and personal data sovereignty.

## ✨ Key Features

- **Private Google Integration:** Unlike other plugins that use shared developer proxies, Obsidian Fellow allows you to use your own **Google Cloud Console Credentials**. Your data moves directly between Google and your computer.
- **Meeting-Ready View:** Optimized for linking calendar events to daily notes and meeting minutes.
- **Read-Only Stability:** Designed as a high-performance viewer to prevent accidental deletions of your primary calendar events from within Obsidian.
- **Multi-Source Support:** Seamlessly view Google Calendars and local ICS files in one unified interface.
- **Custom Branding:** A clean UI that fits perfectly with the Obsidian aesthetic.

## 🚀 Getting Started

### 1. Installation
Currently, Obsidian Fellow is in its first release. To install:
1. Download `main.js`, `manifest.json`, and `styles.css` from the [Latest Release](https://github.com/fkeijzer/obsidian-fellow-extension/releases).
2. Create a folder named `obsidian-fellow-extension` in your vault's `.obsidian/plugins/` directory.
3. Move the downloaded files into that folder.
4. Restart Obsidian and enable the plugin in **Settings > Community Plugins**.

### 2. Setting up Google Calendar (Private Mode)
To use your own Google API credentials for maximum privacy:
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project named "Obsidian Fellow".
3. Enable the **Google Calendar API**.
4. Create **OAuth 2.0 Client ID** credentials (Application type: Desktop).
5. Add `http://127.0.0.1:42813/callback` to your Authorized Redirect URIs.
6. In Obsidian Fellow settings, toggle **"Use custom Google Cloud credentials"** to ON and enter your Client ID and Client Secret.

## 🛠️ Development

If you want to build the plugin yourself:
1. Clone the repository.
2. Run `npm install` to install dependencies.
3. Run `npm run build` to generate the `main.js` file.

## 📄 License
This project is licensed under the **GNU General Public License v3 (GPLv3)**. This ensures that the software remains free and open source for all users. See the [LICENSE](LICENSE) file for the full text.

## 🙏 Credits
Based on the original [Full Calendar](https://github.com/davish/obsidian-full-calendar) plugin by Davis Hershey. Remastered and maintained by Flip Keijzer.