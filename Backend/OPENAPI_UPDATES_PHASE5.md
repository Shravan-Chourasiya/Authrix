# OpenAPI Updates Required for Phase 5 (DOC-M1)

## Critical Route Corrections

### Auth Routes
| Current (Wrong) | Correct | Status |
|----------------|---------|--------|
| `/api/v1/auth/verify` | `/api/v1/auth/otp/verify` | ❌ Needs update |
| `/api/v1/auth/resend-otp` | `/api/v1/auth/otp/resend` | ❌ Needs update |
| `/api/v1/check-username` | `/api/v1/auth/username/available` | ❌ Needs update |
| `/api/v1/is-user` | `/api/v1/auth/me` | ❌ Needs update |

## CSRF Token Documentation

### Security Scheme (Add to `components.securitySchemes`)

```yaml
components:
  securitySchemes:
    cookieAuth:
      type: apiKey
      in: cookie
      name: acToken
      description: |
        Access token cookie set by the server after login.
        Accompanied by rfToken (refresh token) cookie.
        
    csrfToken:
      type: apiKey
      in: header
      name: x-csrf-token
      description: |
        CSRF token required for all mutating requests (POST, PUT, PATCH, DELETE)
        that use cookie authentication.
        
        **Token Delivery:**
        - Returned in response header `X-CSRF-Token` after login
        - Also included in JSON response body as `csrfToken` field
        - Frontend must store and send with every mutating request
        
        **Exempt Endpoints:**
        - `/api/v1/auth/login` (no session yet)
        - `/api/v1/auth/register` (no session yet)
        - `/api/v1/auth/otp/verify` (no session yet)
        - `/api/v1/auth/otp/resend` (no session yet)
        - `/api/v1/auth/password/forgot` (no session yet)
        - `/api/v1/auth/password/forgot/reset` (no session yet)
        - All `/api/v1/client/auth/*` routes (use API key auth, not cookies)
```

### Response Header (Add to relevant responses)

```yaml
headers:
  X-CSRF-Token:
    schema:
      type: string
      pattern: '^[0-9a-f]{64}$'
    description: CSRF token for subsequent mutating requests
```

### Example Login Response

```yaml
/api/v1/auth/login:
  post:
    summary: Login and receive CSRF token
    requestBody:
      required: true
      content:
        application/json:
          schema:
            type: object
            required: [email, password]
            properties:
              email:
                type: string
                format: email
              password:
                type: string
                format: password
    responses:
      '200':
        description: Login successful
        headers:
          X-CSRF-Token:
            schema:
              type: string
            description: CSRF token (64 hex chars)
          Set-Cookie:
            schema:
              type: string
            description: acToken and rfToken cookies
        content:
          application/json:
            schema:
              type: object
              properties:
                success:
                  type: boolean
                data:
                  type: object
                  properties:
                    user:
                      $ref: '#/components/schemas/User'
                    csrfToken:
                      type: string
                      pattern: '^[0-9a-f]{64}$'
```

## Register-Verify Password Field

### `/api/v1/auth/otp/verify?purpose=VERIFY_EMAIL_REGISTER`

**Add password field to request schema:**

```yaml
requestBody:
  required: true
  content:
    application/json:
      schema:
        type: object
        required: [email, otp, password]
        properties:
          email:
            type: string
            format: email
          otp:
            type: string
            pattern: '^[0-9]{6}$'
          password:
            type: string
            format: password
            description: |
              Required only for VERIFY_EMAIL_REGISTER purpose.
              Password is set at verification time, not registration time.
```

## Role Requirements

### Site Admin Routes

All routes under `/api/v1/site-admin/*` require authentication and role-based authorization.

**Admin-Only Routes** (require role=admin):
- `POST /api/v1/site-admin/users` - Create user
- `GET /api/v1/site-admin/users` - List users  
- `GET /api/v1/site-admin/users/:userId` - Get user
- `PATCH /api/v1/site-admin/users/:userId` - Update user
- `POST /api/v1/site-admin/users/:userId/password` - Set password
- `POST /api/v1/site-admin/users/:userId/role` - Change role
- `POST /api/v1/site-admin/users/:userId/suspend` - Suspend user
- `POST /api/v1/site-admin/users/:userId/restore` - Restore user
- `DELETE /api/v1/site-admin/users/:userId` - Delete user
- `POST /api/v1/site-admin/api-keys` - Create API key
- `GET /api/v1/site-admin/api-keys` - List API keys
- `GET /api/v1/site-admin/api-keys/:keyId` - Get API key
- `PATCH /api/v1/site-admin/api-keys/:keyId` - Update API key
- `POST /api/v1/site-admin/api-keys/:keyId/rotate` - Rotate API key
- `DELETE /api/v1/site-admin/api-keys/:keyId` - Delete API key

**Moderator-Accessible Routes** (role=moderator or admin):
- `GET /api/v1/site-admin/subscriptions` - List subscriptions
- `GET /api/v1/site-admin/subscriptions/:subscriptionId` - Get subscription
- `GET /api/v1/site-admin/metrics/*` - View metrics
- `GET /api/v1/site-admin/audit-logs` - View audit logs
- `GET /api/v1/site-admin/security-events` - View security events

**Security Definition:**

```yaml
paths:
  /api/v1/site-admin/users:
    post:
      summary: Create new user (admin only)
      security:
        - cookieAuth: []
          csrfToken: []
      tags: [Site Admin]
      description: |
        **Role Required:** admin
        
        Moderators will receive 403 Forbidden.
      responses:
        '401':
          description: Unauthorized - no valid session
        '403':
          description: Forbidden - insufficient role (requires admin)
```

## Real Response Shapes

### Common Error Response

```yaml
components:
  schemas:
    ErrorResponse:
      type: object
      properties:
        success:
          type: boolean
          example: false
        message:
          type: string
        code:
          type: string
          description: Machine-readable error code
        requiresReAuth:
          type: boolean
          description: Whether client should re-authenticate
```

### CSRF Error Codes

```yaml
CsrfMissing:
  description: No x-csrf-token header provided
  value:
    success: false
    code: "CsrfMissing"
    message: "CSRF token required"
    requiresReAuth: false

CsrfInvalid:
  description: CSRF token does not match session
  value:
    success: false
    code: "CsrfInvalid"
    message: "Invalid CSRF token"
    requiresReAuth: false
```

## Missing Endpoints to Document

The following routes exist in code but are not in `openapi.yaml`:

**Auth Routes:**
- `GET /api/v1/auth/me` (replaced /is-user)
- `POST /api/v1/auth/otp/verify` (replaced /auth/verify)
- `POST /api/v1/auth/otp/resend` (replaced /auth/resend-otp)
- `GET /api/v1/auth/username/available` (replaced /check-username)
- `PATCH /api/v1/auth/account` (account updates)
- `PATCH /api/v1/auth/account/profile` (profile + avatar upload)
- `POST /api/v1/auth/password/forgot`
- `POST /api/v1/auth/password/forgot/reset`
- `POST /api/v1/auth/account/2fa/enable`
- `POST /api/v1/auth/account/2fa/verify`
- `POST /api/v1/auth/account/2fa/disable`

**General Routes:**
- `POST /api/v1/contact` (replaced /user/contact-us)

## Implementation Priority

1. **High Priority:**
   - Fix the 4 incorrect route paths
   - Add CSRF security scheme and documentation
   - Add password field to register-verify endpoint
   - Document role requirements

2. **Medium Priority:**
   - Add all missing endpoints
   - Update response schemas to match controllers

3. **Low Priority:**
   - Add detailed examples for every endpoint
   - Add rate limit documentation

## Validation

A test script should verify:
1. Every path in `openapi.yaml` exists in route files
2. Every route in route files is documented in `openapi.yaml`
3. CSRF-required endpoints document the `csrfToken` security requirement
4. Role-restricted endpoints document role requirements

---

**Note:** Full OpenAPI regeneration should be done programmatically by parsing route files, controllers, and Zod schemas. This document provides the critical manual updates needed for Phase 5 completion.
