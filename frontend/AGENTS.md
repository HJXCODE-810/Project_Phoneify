# Frontend guidance

- This is a React application built with Vite. Keep UI changes within the existing role-specific routes and shared components.
- Use the existing API client modules rather than introducing direct ad hoc calls where an API module already exists.
- Every variable prefixed with `VITE_` is compiled into browser-visible code. Never place SMTP credentials, database URLs, service-role keys, JWT signing secrets, or cron/API secrets in frontend config.
- Follow existing authentication and role checks for customer, executive, and admin screens. Do not treat hiding a button as authorization; enforcement belongs on the backend too.
- The sell catalog has checked-in fallback images and uses Cloudinary URLs for newly uploaded admin images. Never put Cloudinary API secrets in frontend variables.
- Build command: `npm run build` from this directory. The current `lint` script is only a placeholder.
