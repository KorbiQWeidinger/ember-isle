export default {
  build: {
    assetsDir: "bundles",
    rolldownOptions: {
      input: ["index.html", "assets/index.html", "fox/index.html"],
    },
  },
};
