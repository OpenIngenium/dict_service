// Reply for an unexpected (usually database) error. The real error is logged
// server-side with the request id; the caller gets a generic message with a
// hint and that id as a reference, never the raw database message.
export function sendError(request, reply, error, action, statusCode = 400) {
  request.log.error({ err: error, reference: request.id }, `Failed to ${action}`);

  const serverError = statusCode >= 500;
  const hint = serverError
    ? `Could not ${action} because of a server problem. Try again later.`
    : `Could not ${action}. Check the values in your request and try again.`;

  return reply.code(statusCode).send({
    error: serverError ? 'Internal Server Error' : 'Bad Request',
    message: `${hint} If it keeps failing, contact an administrator with reference ${request.id}.`
  });
}
