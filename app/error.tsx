"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="narrow" role="alert">
      <h1>Something went wrong <span lang="ta">· ஏதோ தவறு நடந்துவிட்டது</span></h1>
      <p>Nothing on your website was changed. Please try again. <span lang="ta">உங்கள் இணையதளத்தில் எதுவும் மாறவில்லை. மீண்டும் முயற்சிக்கவும்.</span></p>
      <p><button onClick={reset}>Try again <span lang="ta">· மீண்டும்</span></button></p>
    </main>
  );
}
