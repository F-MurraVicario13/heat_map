/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#172033",
        mist: "#f4f6fb",
        positive: "#0c8f5d",
        negative: "#d14f45",
        accent: "#1167b1",
      },
      boxShadow: {
        panel: "0 20px 50px rgba(21, 34, 56, 0.14)",
      },
    },
  },
  plugins: [],
};
