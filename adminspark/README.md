# AdminSpark

A complete, self-hosted, production-grade admin panel generator. Define your database schema in a single YAML file and get a fully functional admin dashboard automatically.

## Features

- **Schema-Driven**: Define collections, fields, relations, and UI preferences in `schema.yml`
- **Dynamic Runtime**: No code generation - everything is interpreted at runtime
- **Multi-Database**: Support for SQLite and PostgreSQL target databases
- **Security First**: JWT authentication, bcrypt passwords, CSRF protection, role-based permissions
- **Full CRUD**: Create, read, update, delete with search, sort, pagination
- **Relations**: One-to-many relationships with automatic display field resolution
- **File Uploads**: Built-in support for file uploads with multer
- **CSV Export**: Export filtered data as CSV
- **Audit Log**: Track all user actions
- **User Management**: Built-in admin user management
- **Responsive UI**: Clean, modern interface that works on all devices

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment file
cp .env.example .env

# Run migrations (creates admin users, roles, etc.)
npm run migrate

# Start the server
npm start
```

Visit http://localhost:3000/admin and login with:
- Email: `admin@adminspark.local`
- Password: `admin`

## Configuration

### Environment Variables (.env)

```env
PORT=3000
NODE_ENV=development

# AdminSpark's internal database
ADMIN_DB_PATH=./data/adminspark.db

# Target database (your app's data)
TARGET_DB_TYPE=sqlite
TARGET_DB_PATH=./data/app.db

# For PostgreSQL:
# TARGET_DB_TYPE=postgres
# TARGET_DB_HOST=localhost
# TARGET_DB_PORT=5432
# TARGET_DB_NAME=myapp
# TARGET_DB_USER=myuser
# TARGET_DB_PASSWORD=mypassword

JWT_SECRET=your-secret-key
SESSION_SECRET=your-session-secret
UPLOAD_DIR=./uploads
```

### Schema Definition (schema.yml)

Create a `schema.yml` file in the project root:

```yaml
collections:
  products:
    label: "Products"
    table: "products"
    primaryKey: "id"
    list:
      columns: [name, price, category_id, in_stock, created_at]
      searchFields: [name, description]
      defaultSort: "-created_at"
      perPage: 25
    form:
      fields:
        - name: name
          type: string
          required: true
          maxLength: 100
        - name: description
          type: text
        - name: price
          type: float
          min: 0
        - name: category_id
          type: relation
          relation:
            collection: categories
            displayField: name
            foreignKey: category_id
            targetKey: id
        - name: in_stock
          type: boolean
          default: true
        - name: image_url
          type: string
          inputType: url
        - name: created_at
          type: datetime
          readOnly: true
          autoSetOnCreate: true

  categories:
    label: "Categories"
    table: "categories"
    primaryKey: "id"
    list:
      columns: [name]
    form:
      fields:
        - name: name
          type: string
          required: true
```

## Field Types

| Type | Description | Options |
|------|-------------|---------|
| `string` | Single-line text | `maxLength`, `inputType` (email, url) |
| `text` | Multi-line text area | `maxLength` |
| `integer` | Whole number | `min`, `max` |
| `float` | Decimal number | `min`, `max` |
| `boolean` | Checkbox | `default` |
| `date` | Date picker | - |
| `datetime` | Date/time picker | `readOnly`, `autoSetOnCreate` |
| `select` | Dropdown | `options: [{value, label}]` |
| `relation` | Foreign key dropdown | `relation: {collection, displayField, targetKey}` |
| `file` | File upload | `accept` |

## Routes

### Authentication
- `GET /admin/login` - Login page
- `POST /api/auth/login` - Login API
- `POST /api/auth/logout` - Logout API
- `GET /api/auth/refresh` - Refresh token

### Collections
- `GET /admin/:collection` - List view with search, sort, pagination
- `GET /admin/:collection/create` - Create form
- `POST /admin/:collection/create` - Handle create
- `GET /admin/:collection/:id/edit` - Edit form
- `POST /admin/:collection/:id/update` - Handle update
- `POST /admin/:collection/:id/delete` - Delete record
- `POST /admin/:collection/bulk-delete` - Bulk delete
- `GET /admin/:collection/export` - CSV export

### Admin
- `GET /admin/users` - User management
- `GET /admin/audit` - Audit log

## Permissions

Roles are defined in the `roles` table with `permissions_json`:

```json
{
  "products": ["read", "create", "update", "delete"],
  "categories": ["read", "update"]
}
```

Or use wildcard for all collections:

```json
{
  "*": ["read", "create", "update", "delete"]
}
```

Default roles:
- **admin**: Full access to everything
- **editor**: Read and update on all collections (no delete, no user management)

## Project Structure

```
adminspark/
├── config/           # Schema loader
├── db/               # Database migrations
├── middleware/       # Auth, permissions, CSRF
├── routes/           # Express route handlers
├── utils/            # Query builder, validators, exporters
├── views/            # EJS templates
│   ├── dashboard/    # Collection views
│   └── partials/     # Reusable components
├── public/           # Static assets
│   ├── css/          # Styles
│   └── js/           # Client-side JS
├── data/             # SQLite databases
├── uploads/          # Uploaded files
├── schema.yml        # Your schema definition
├── server.js         # Main entry point
└── package.json
```

## Security Features

- JWT tokens in httpOnly, secure, sameSite cookies
- Short-lived access tokens (15 min) with refresh tokens (7 days)
- bcrypt password hashing (10 rounds)
- CSRF protection via csurf
- Parameterized queries (no SQL injection)
- Role-based access control per collection/action
- Audit logging of all mutations

## License

MIT
