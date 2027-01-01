import { getHomeData } from "@/lib/rebahin/queries";
import BillboardHero from "@/components/home/BillboardHero";
import Rail from "@/components/row/Rail";

export const revalidate = 600;

export default async function HomePage() {
  const data = await getHomeData();

  return (
    <>
      <BillboardHero slides={data.hero} />
      <div className="home-rails">
        {data.rails.map((rail) => (
          <Rail key={rail.id} rail={rail} />
        ))}
      </div>
    </>
  );
}
