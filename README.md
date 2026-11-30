# Real-Time Customer Support & Helpdesk System

A full-stack customer support and helpdesk application built with **Python, Django, Django REST Framework, Django Channels, PostgreSQL, and Celery**.

The system allows customers to create and track support tickets, support agents to manage and resolve tickets, and administrators to oversee ticket operations. It also provides real-time chat, notifications, and asynchronous email processing.

**GitHub Repository:** [Hitendra15/realtime-helpdesk](https://github.com/Hitendra15/realtime-helpdesk)

---

## Screenshots

| Login Page | Customer Dashboard |
|---|---|
| ![Login Page](screenshots/login.png) | ![Customer Dashboard](screenshots/customer-dashboard.png) |

| Ticket Management | Ticket Details |
|---|---|
| ![Ticket List](screenshots/ticket-list.png) | ![Ticket Details](screenshots/ticket-details.png) |

| Real-Time Chat | Notifications |
|---|---|
| ![Live Chat](screenshots/live-chat.png) | ![Notifications](screenshots/notifications.png) |

| Agent Dashboard | Admin Dashboard |
|---|---|
| ![Agent Dashboard](screenshots/agent-dashboard.png) | ![Admin Dashboard](screenshots/admin-dashboard.png) |


---

## Key Features

### 1. Authentication & Authorization
- JWT-based authentication using SimpleJWT.
- Custom Django user model.
- Role-based access for Customers, Support Agents, and Administrators.
- Protected API endpoints.

### 2. Ticket Management
- Create and manage support tickets.
- Categorize tickets and set priorities.
- Assign tickets to support agents.
- Update ticket status.
- Search, filter, and paginate tickets.
- Maintain ticket activity history.
- Archive and restore tickets.

### 3. Ticket Attachments
- Upload ticket attachments.
- List and download uploaded files.
- File extension and size validation.
- Secure attachment handling.

### 4. Real-Time Chat
- Real-time communication using Django Channels and WebSockets.
- Conversation management linked to support tickets.
- Message history.
- Message read receipts.
- JWT-based WebSocket authentication.

### 5. Real-Time Notifications
- Notifications for supported ticket and conversation events.
- Instant notification delivery using WebSockets.
- Mark individual notifications as read.
- Mark all notifications as read.
- Unread notification tracking.

### 6. Background Tasks
- Asynchronous email notifications using Celery.
- Background task processing.
- Celery Beat support for scheduled tasks.

### 7. API & Backend Features
- REST APIs using Django REST Framework.
- API documentation using drf-spectacular.
- Pagination, filtering, searching, and ordering.
- API throttling.
- Centralized exception handling.
- Application logging.
- Automated tests.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| Python | Programming language |
| Django | Backend framework |
| Django REST Framework | REST API development |
| SimpleJWT | JWT authentication |
| Django Channels | Real-time communication |
| WebSockets | Live chat and notifications |
| PostgreSQL | Relational database |
| Celery | Background task processing |
| Celery Beat | Scheduled tasks |
| Redis-compatible service | Channel layer and task broker |
| HTML5 & CSS3 | Frontend |
| Bootstrap | UI styling |
| JavaScript & jQuery | Frontend interactions |
| Git & GitHub | Version control |

---

## Project Architecture

The project maintains separate backend and frontend directories.

```text
realtime-helpdesk/
│
├── backend/
│   ├── apps/
│   │   ├── accounts/
│   │   ├── tickets/
│   │   ├── conversations/
│   │   └── notifications/
│   │
│   ├── config/
│   │   ├── settings.py
│   │   ├── urls.py
│   │   ├── asgi.py
│   │   ├── wsgi.py
│   │   └── celery.py
│   │
│   ├── manage.py
│   ├── logs/
│   └── media/
│
├── frontend/
│   ├── templates/
│   │   └── frontend/
│   └── static/
│       └── frontend/
│           ├── css/
│           └── js/
│
├── screenshots/
├── .env.example
├── .gitignore
├── requirements.txt
└── README.md
```

### Application Flow

```text
                 Browser
                    |
                    |
             Django Application
                    |
          -----------------------
          |          |          |
          |          |          |
       REST API   WebSocket   Celery
          |          |          |
          |       Channels    Background
          |          |         Tasks
          |          |          |
          -------- PostgreSQL ---
```

---

## Installation & Setup

Follow these instructions to run the project locally.

### Prerequisites

Install the following tools:

- Python 3.11
- PostgreSQL
- Redis or a compatible service such as Memurai
- Git

### Step 1: Clone the Repository

```bash
git clone https://github.com/Hitendra15/realtime-helpdesk.git

cd realtime-helpdesk
```

### Step 2: Create a Virtual Environment

```bash
python -m venv .venv
```

Activate the environment.

**Windows:**

```bash
.venv\Scripts\activate
```

**Linux / macOS:**

```bash
source .venv/bin/activate
```

### Step 3: Install Dependencies

```bash
pip install -r requirements.txt
```

### Step 4: Configure Environment Variables

Create a `.env` file in the project root using `.env.example` as a template.

**Windows PowerShell:**

```powershell
Copy-Item .env.example .env
```

**Linux / macOS / Git Bash:**

```bash
cp .env.example .env
```

Update the values according to your local configuration:

- Django secret key
- Debug mode
- PostgreSQL database credentials
- Redis connection settings
- Email configuration

Make sure the variable names match those used in `backend/config/settings.py`.

**Important:** Never commit your actual `.env` file or expose passwords, secret keys, or access tokens.

### Step 5: Configure PostgreSQL

Create a PostgreSQL database for the application.

Example:

```sql
CREATE DATABASE realtime_helpdesk;
```

Configure the database credentials in your `.env` file.

### Step 6: Start Redis or Memurai

Start your Redis-compatible service and ensure it is accessible using the connection settings configured in your environment.

### Step 7: Run Database Migrations

From the project root:

```bash
python backend/manage.py migrate
```

### Step 8: Create a Superuser

```bash
python backend/manage.py createsuperuser
```

Follow the instructions to create your administrator account.

### Step 9: Start the Django Server

```bash
python backend/manage.py runserver
```

Open the application:

```text
http://127.0.0.1:8000/
```

### Step 10: Start Celery Worker

Open another terminal, activate your virtual environment, and execute:

```bash
cd backend

celery -A config worker --loglevel=info --pool=solo
```

### Step 11: Start Celery Beat

For scheduled background tasks, open another terminal:

```bash
cd backend

celery -A config beat --loglevel=info
```

Keep the required services running while testing the application.

---

## Real-Time Communication

Django Channels handles WebSocket communication for live conversations and notifications.

The application supports:

- Real-time chat between authorized users.
- Conversation-specific WebSocket connections.
- User-specific notification groups.
- JWT authentication for WebSocket connections.
- Message read receipts.

Example notification WebSocket connection:

```text
/ws/notifications/?token=<ACCESS_TOKEN>
```

A valid JWT access token is required.

---

## Background Task Processing

Celery is used to process supported email notification tasks asynchronously.

This helps avoid making users wait for email processing during normal application requests.

Start the Celery worker:

```bash
cd backend

celery -A config worker --loglevel=info --pool=solo
```

Start Celery Beat when scheduled tasks are configured:

```bash
cd backend

celery -A config beat --loglevel=info
```

---

## API Documentation

The backend provides REST API endpoints for:

- Authentication and JWT token management.
- Ticket categories.
- Ticket creation and management.
- Ticket assignment and status updates.
- Ticket activity history.
- Ticket attachments.
- Conversations and messages.
- Notifications.

API documentation is supported through **drf-spectacular**. Refer to the project's URL configuration for the configured documentation route.

---

## Security

The application includes several security-related practices:

- JWT authentication.
- Role-based authorization.
- Protected backend endpoints.
- File extension and size validation.
- API throttling.
- Environment-based configuration.
- Centralized exception handling.

Frontend navigation restrictions are not a replacement for backend authorization. Permissions must always be enforced on the server.

---

## Future Enhancements

Potential improvements for future development:

- Expand automated test coverage.
- Add CI/CD workflows.
- Improve monitoring and logging.
- Add more reporting and analytics features.
- Improve deployment and production documentation.

---

## Author

**Hitendra Marathe**

Python Backend Developer

- GitHub: [Hitendra15](https://github.com/Hitendra15)
- LinkedIn: [Hitendra Marathe](https://www.linkedin.com/in/hitendra-marathe-98599722b/)

---

## License

This project is currently shared for portfolio and educational purposes. Add a license file if you want to define formal reuse and distribution permissions.
