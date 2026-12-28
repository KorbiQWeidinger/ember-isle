// Where a file of public/boss lies. Its sign is added when it is fetched, see src/core/files.js.
export const address = (path) => `${import.meta.env.BASE_URL}boss/${path}`;
