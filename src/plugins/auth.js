// auth.js
import fp from 'fastify-plugin';
import jwt from 'jsonwebtoken';

async function authPlugin(fastify, options) {
  const { secret } = options;

  if (!secret) {
    throw new Error('Secret must be provided for auth plugin');
  }

  // Add an authentication decorator
  fastify.decorate('authenticate', async function (request, reply) {
    try {
      const authHeader = request.headers.authorization;

      if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
        return reply.code(401).send({ message: 'Missing or invalid Authorization header' });
      }

      const token = authHeader.slice(7); // remove "Bearer "

      // Verify the token (you can replace this logic with your own)
      // Only RS256 tokens signed by auth-service (or ingenium-lib) are accepted
      const decoded = jwt.verify(token, secret, { algorithms: ['RS256'] });

      // Attach user info to request
      request.user = decoded;
    } catch (err) {
      return reply.code(401).send({ message: 'Invalid or expired token' });
    }
  });

  // Require a scope in the token verified by `authenticate` (request.user).
  // Scopes may be `{ scope, venue_group_id }` objects or plain strings.
  fastify.decorate('requireScope', function (scope) {
    return async function checkScope(request, reply) {
      const scopes = Array.isArray(request.user?.scopes) ? request.user.scopes : [];
      const names = scopes.map((s) => s?.scope ?? s);
      if (!names.includes(scope)) {
        return reply.code(403).send({ message: 'user does not have the permission' });
      }
    };
  });
}

export default fp(authPlugin);
