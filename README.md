# 💸 SplitMate

**SplitMate** is a full-stack collaborative expense-tracking and bill-splitting web application designed for roommates, group trips, and shared events. Log shared expenses, split bills using custom rules, automatically simplify group debts, and settle balances effortlessly.

---

## ✨ Key Features

* **Group & Trip Workspaces:** Create dedicated groups for roommates, vacations, dinners, or events and invite members via email or shareable links.
* **Flexible Expense Splitting:** Split bills equally, by exact amounts, by percentages, or by shares.
* **Smart Debt Simplification:** Minimizes the total number of transactions required to settle up across a group using a graph-based debt reduction algorithm.
* **Real-Time Balance Tracking:** Instantly see who owes whom and track net balances across all active groups.
* **Settlement & Payment Logs:** Record cash, bank transfer, or UPI settlements with timestamps and optional notes.
* **Expense Categorization & Analytics:** Visualize group spending by category (Food, Travel, Rent, Utilities) and export summaries to CSV.

---

## 🛠️ Tech Stack

*(Update this section to match your actual implementation)*

* **Frontend:** React / Next.js, Tailwind CSS
* **Backend:** Node.js, Express / Spring Boot
* **Database:** PostgreSQL / MongoDB
* **Authentication:** JWT / OAuth (Google)
* **Deployment:** Vercel / Docker / Render

---

## 🚀 Getting Started

### Prerequisites
Make sure you have the following installed on your machine:
* **Node.js** (v18 or higher)
* **npm** or **yarn**
* **Git**

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com
   cd splitmate
   ```

2. **Install dependencies**
   ```bash
   # Install server dependencies
   cd server
   npm install

   # Install client dependencies
   cd ../client
   npm install
   ```

3. **Configure Environment Variables**
   Create a `.env` file in the `server` (and/or root) directory and add your configuration:
   ```env
   PORT=5000
   DATABASE_URL=your_database_connection_string
   JWT_SECRET=your_super_secret_key
   CLIENT_URL=http://localhost:3000
   ```

4. **Run the application**
   ```bash
   # Start the backend server
   cd server
   npm run dev

   # Start the frontend (in a new terminal)
   cd client
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser to view the app.

---

## 📁 Project Structure

```text
splitmate/
├── client/                 # Frontend application
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   ├── pages/          # Application views/routes
│   │   ├── services/       # API integration
│   │   └── utils/          # Formatting & split calculation helpers
├── server/                 # Backend API
│   ├── controllers/        # Route handlers & business logic
│   ├── models/             # Database schemas
│   ├── routes/             # REST API endpoints
│   └── utils/              # Debt simplification algorithm
└── README.md
```

---

## 📸 Screenshots

| Dashboard | Add Expense | Group Balances |
| :---: | :---: | :---: |
| ![Dashboard](https://placeholder.com) | ![Add Expense](https://placeholder.com) | ![Balances](https://placeholder.com) |

---

## 🤝 Contributing

Contributions are welcome! To contribute:
1. Fork the repository.
2. Create a new feature branch (`git checkout -b feature/your-feature`).
3. Commit your changes (`git commit -m 'Add some feature'`).
4. Push to the branch (`git push origin feature/your-feature`).
5. Open a Pull Request.

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
