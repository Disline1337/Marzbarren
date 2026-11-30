export const updateThemeColor = (colorMode: "light" | "dark") => {
  const el = document.querySelector('meta[name="theme-color"]');
  el?.setAttribute("content", colorMode == "dark" ? "#0d1017" : "#f8fafc");
};
