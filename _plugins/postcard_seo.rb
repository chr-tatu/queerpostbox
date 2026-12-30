# Prepares each postcard's data for search engines and social previews.
module PostcardSeo
  MAX_LENGTH = 160

  module_function

  # "Postcard from Italy about legacy: Walking roads built to last..."
  def description(post, countries)
    country = countries.find { |c| c["code"] == post.data["country"] }
    intro = +"Postcard"
    intro << " from #{country["name"]}" if country
    intro << " about #{post.data["topic"].to_s.downcase}" if post.data["topic"]

    text = post.content.to_s.gsub(/<[^>]+>/, " ").gsub(/[*_`#>]/, "").split.join(" ")
    text.empty? ? "#{intro}." : shorten("#{intro}: #{text}")
  end

  # Cut at a word, so the description never ends mid-word.
  def shorten(text)
    return text if text.length <= MAX_LENGTH

    "#{text[0, MAX_LENGTH - 1].sub(/\s+\S*\z/, "")}…"
  end
end

Jekyll::Hooks.register :site, :post_read do |site|
  countries = site.data["countries"] || []

  site.posts.docs.each do |post|
    # YAML reads an unquoted `country: NO` (Norway) as false.
    post.data["country"] = "NO" if post.data["country"] == false

    # jekyll-seo-tag reads `image`, while postcards store it as `image-front`.
    post.data["image"] ||= post.data["image-front"] if post.data["image-front"]

    # `description:` in front matter wins over the generated one.
    post.data["description"] ||= PostcardSeo.description(post, countries)
  end
end
