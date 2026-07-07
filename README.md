# Mighty Auditor - Reusable Website Page & Link Auditor

Mighty Auditor is a standalone, lightweight, real-time website crawler and page loader validator. Built as a fully reusable tool, it allows you to input any website URL, recursively audit every internal page and asset, and view results live in a premium dashboard.

---

## Features

- **Recursive Audit**: Automatically extracts and follows internal links to audit the entire website.
- **Server-Sent Events (SSE)**: Streams scan results in real-time. You see status codes, elapsed times, and redirects dynamically as the crawler works.
- **Aesthetic Dashboard**: A glassmorphic design featuring dark mode, dynamic metrics, and smooth micro-animations.
- **Filtering & Search**: Search matching URLs or filter by status: All, OK (2xx), Redirects (3xx), and Failed.
- **Asset Checking**: Validates loading status for primary pages and critical assets (PDFs, style templates, images).

---

## Technical Stack

- **Backend**: Node.js & Express
- **Frontend**: Vanilla HTML5, CSS3, and JavaScript (No complex frameworks or build steps required, making it highly portable).

---

## Getting Started

### Prerequisites

Make sure you have [Node.js](https://nodejs.org/) installed (LTS version recommended).

### Running Locally

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Start the Server**:
   ```bash
   npm start
   ```

3. **Open the Application**:
   Open your browser and navigate to:
   ```
   http://localhost:3000
   ```

4. Enter a website URL (e.g. `https://weboxsolutions.com/`) and click **Start Scan**.

---

## Reusing/Hosting in a Remote Repository

This folder is initialized as a clean Git repository. You can push it to GitHub, GitLab, or bitbucket to reuse it across all your projects:

1. Create a blank repository on your Git hosting provider (e.g. GitHub).
2. Link your local project to the remote repository:
   ```bash
   git remote add origin <your-git-repo-url>
   ```
3. Commit and push the files:
   ```bash
   git add .
   git commit -m "Initial commit of Mighty Auditor Link Checker"
   git branch -M main
   git push -u origin main
   ```

---

## Development Notes

- **Max Pages Ceiling**: For safety and rate-limit prevention, the crawler has a default limit of `100` pages per scan. You can adjust this value (`maxPages`) in `server.js`.
- **Concurrent Workers**: Processes links in batches of `5` simultaneously. You can tweak `maxConcurrency` in `server.js` for faster speeds.
