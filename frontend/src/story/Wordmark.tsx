// 11-unit lettering with a common 3-unit stroke and stepped outer corners.
const letters = {
  B: "M0 0H9V1H10V5H9V6H10V10H9V11H0Z M3 2V4.5H7V2Z M3 6.5V9H7V6.5Z",
  L: "M0 0H3V8.5H9V11H0Z",
  A: "M0 11V2H1V1H2V0H8V1H9V2H10V11H7V7H3V11Z M3 2.5V5H7V2.5Z",
  C: "M0 1H1V0H9V1H10V4H7V2.5H3V8.5H7V7H10V10H9V11H1V10H0Z",
  K: "M0 0H3V4H5V3H6V2H7V0H10V3H9V4H8V5H7V6H8V7H9V8H10V11H7V9H6V8H5V7H3V11H0Z",
  O: "M0 1H1V0H9V1H10V10H9V11H1V10H0Z M3 2.5V8.5H7V2.5Z",
  X: "M0 0H3V2H4V3.5H6V2H7V0H10V3H9V4H8V5H7V6H8V7H9V8H10V11H7V9H6V7.5H4V9H3V11H0V8H1V7H2V6H3V5H2V4H1V3H0Z",
};
const positions = [0, 11.2, 21.4, 32.6, 43.8, 55, 66.2, 77.4];
export function Wordmark() {
  return (
    <svg
      viewBox="0 0 87.4 11"
      aria-hidden="true"
      fill="currentColor"
      fillRule="evenodd"
    >
      {"BLACKBOX".split("").map((letter, i) => (
        <path
          key={i}
          transform={"translate(" + positions[i] + " 0)"}
          d={letters[letter as keyof typeof letters]}
        />
      ))}
    </svg>
  );
}
