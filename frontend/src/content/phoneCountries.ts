import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js/max";

const flags = import.meta.glob<string>("../assets/images/flags/*.svg", {
  eager: true,
  query: "?url&no-inline",
  import: "default",
});
const names = new Intl.DisplayNames(["en"], { type: "region" });
export const phoneCountries = getCountries()
  .map((country) => ({
    country,
    name: names.of(country) ?? country,
    callingCode: getCountryCallingCode(country),
    flag: flags[`../assets/images/flags/${country.toLowerCase()}.svg`],
  }))
  .sort((left, right) => {
    if (left.country === "US") return -1;
    if (right.country === "US") return 1;
    return left.name.localeCompare(right.name, "en");
  });

export function phoneCountry(country: CountryCode) {
  return phoneCountries.find((item) => item.country === country)!;
}
