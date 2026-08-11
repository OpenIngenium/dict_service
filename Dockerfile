# Lightweight Node.js runtime matching the pinned LTS (see .nvmrc)
FROM cae-artifactory.jpl.nasa.gov:17001/node:24.19.0-alpine

# Set the working directory inside the container
WORKDIR /app

# Install production dependencies first so this layer is cached and only
# rebuilt when the dependency manifests change.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy the application source
COPY src ./src

# Expose the port Fastify will listen on
EXPOSE 5000

# Start the Fastify app using app.js
CMD ["node", "src/app.js"]