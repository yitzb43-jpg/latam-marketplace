import NextLink from "next/link";

// Every link on the site. Next.js normally loads each linked page in the background as soon as the
// link is on screen, which ran the server up to 27 times for one visit. This one waits for the tap.
export default function Link(props: React.ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
