-- Expand names from the editor palette to CSS when Zettlr exports HTML.
local colors = {}
local html_formats = {
  html = true, html4 = true, html5 = true, chunkedhtml = true,
  epub = true, epub2 = true, epub3 = true,
  revealjs = true, s5 = true, slideous = true, slidy = true, dzslides = true
}

return {
  {
    Meta = function (meta)
      if type(meta.zettlr) == "table" and type(meta.zettlr.highlight_colors) == "table" then
        colors = meta.zettlr.highlight_colors
        meta.zettlr.highlight_colors = nil
      end
      return meta
    end
  },
  {
    Span = function (span)
      local name = span.attributes.color
      if not html_formats[FORMAT] or not name or not span.classes:includes("mark") then
        return nil
      end

      local color = colors[name:lower()]
      if not color then
        return nil
      end
      color = pandoc.utils.stringify(color)
      if not color:match("^#%x%x%x%x%x%x%x%x$") then
        return nil
      end

      local style = span.attributes.style
      span.attributes.style = "background-color: " .. color
      if style and style ~= "" then
        span.attributes.style = span.attributes.style .. "; " .. style
      end
      span.attributes.color = nil
      return span
    end
  }
}
