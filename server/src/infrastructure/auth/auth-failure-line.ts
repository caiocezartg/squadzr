/**
 * The log line of a failure Better Auth caught. A visitor can provoke some of them, so Sentry limits this line
 * on its own. It is apart from the code that writes it, which loads Better Auth.
 */
export const AUTH_FAILURE_LINE = 'Better Auth failed a request'
