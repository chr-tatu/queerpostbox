# Use each postcard's front image as its social preview image.
# jekyll-seo-tag reads `image`, while postcards store it as `image-front`.
Jekyll::Hooks.register :posts, :pre_render do |post|
  post.data["image"] ||= post.data["image-front"] if post.data["image-front"]
end
