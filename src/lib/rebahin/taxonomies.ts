export interface Category {
  name: string;
  slug: string;
}

export const GENRES: Category[] = [
  { name: "Action", slug: "action" },
  { name: "Adventure", slug: "adventure" },
  { name: "Animation", slug: "animation" },
  { name: "Comedy", slug: "comedy" },
  { name: "Crime", slug: "crime" },
  { name: "Drama", slug: "drama" },
  { name: "Horror", slug: "horror" },
  { name: "Mystery", slug: "mystery" },
  { name: "Romance", slug: "romance" },
  { name: "Sci-Fi", slug: "science-fiction" },
  { name: "Thriller", slug: "thriller" },
  { name: "War", slug: "war" },
];

export const SERIES_CATEGORIES: Category[] = [
  { name: "Anime", slug: "animation" },
  { name: "Barat", slug: "westseries" },
  { name: "Jepang", slug: "drama-jepang" },
  { name: "Korea", slug: "drama-korea" },
  { name: "Mandarin", slug: "drama-china" },
  { name: "Thailand", slug: "thailand-series" },
  { name: "Indonesia", slug: "series-indonesia" },
  { name: "Malaysia", slug: "drama/series-malaysia" },
];

export const COUNTRIES: Category[] = [
  { name: "Amerika", slug: "usa" },
  { name: "Australia", slug: "australia" },
  { name: "Canada", slug: "canada" },
  { name: "China", slug: "cn" },
  { name: "France", slug: "france" },
  { name: "India", slug: "india" },
  { name: "Indonesia", slug: "indonesia" },
  { name: "Jepang", slug: "japan" },
  { name: "Korea", slug: "south-korea" },
  { name: "Philippines", slug: "philippines" },
  { name: "Taiwan", slug: "taiwan" },
  { name: "Thailand", slug: "thailand" },
];

export const YEARS: string[] = [
  "2026",
  "2025",
  "2024",
  "2023",
  "2022",
  "2021",
  "2020",
  "2019",
  "2018",
  "2017",
  "2016",
  "2015",
  "2014",
  "2013",
  "2012",
  "2011",
  "2010",
];

export const QUALITIES: Category[] = [
  { name: "CAM", slug: "cam" },
  { name: "HD", slug: "hd" },
];

export const TOOLS_PAGES: { name: string; slug: string; path: string }[] = [
  {
    name: "Tutorial Download dengan IDM",
    slug: "tutorial-download-internet-download-manager",
    path: "/tutorial-download-internet-download-manager/",
  },
  {
    name: "Mengatasi Pemblokiran Internet Sehat",
    slug: "mengatasi-pemblokiran-internet-sehat",
    path: "/mengatasi-pemblokiran-internet-sehat/",
  },
];

export function findGenre(slug: string): Category | undefined {
  return [...GENRES, ...SERIES_CATEGORIES].find((g) => g.slug === slug);
}

export function findCountry(slug: string): Category | undefined {
  return COUNTRIES.find((c) => c.slug === slug);
}
