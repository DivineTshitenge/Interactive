import { Hero } from "@/components/home/hero";
import { HowItWorks } from "@/components/home/how-it-works";
import { HomeCatalog } from "@/components/stories/live-catalog";
import { isDemoContent, repositories } from "@/data";

export default async function HomePage() {
  const [stories, categories] = await Promise.all([repositories.stories.listStories(), repositories.stories.listCategories()]);

  return (
    <>
      <Hero />
      <div className="container-page">
        <HomeCatalog stories={stories} categories={categories} demo={isDemoContent} />
        <HowItWorks />
      </div>
    </>
  );
}
