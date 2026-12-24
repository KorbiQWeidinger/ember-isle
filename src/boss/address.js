// Where a file of public/boss lies. Its address changes with its content, so no browser shows an old one.
const versions = __BOSS_FILES__;
export const address = (path) => `${import.meta.env.BASE_URL}boss/${path}${versions[path] ? `?v=${versions[path]}` : ""}`;
