---
layout: default
title: Impressum
description: Who runs Queer Postbox and how to reach them.
permalink: /impressum/
---
{% assign owner = site.impressum %}
{% assign complete = false %}
{% if owner.street != "" and owner.postal != "" %}{% assign complete = true %}{% endif %}

<link rel="stylesheet" href="{{ '/assets/css/privacy.css' | relative_url }}?v={{ site.time | date: '%s' }}">

<div class="privacy-page" markdown="1">

# Impressum

Legal notice under § 18 of the German State Media Treaty (MStV)
{: .privacy-updated}

{% unless complete %}
<p class="privacy-status"><span class="privacy-tag">In development</span> Queer Postbox hasn’t launched yet. The postal address will be added here before it does.</p>
{% endunless %}

## Who runs this website

{% if complete %}
{{ owner.name }}<br>
{% if owner.care_of != "" %}{{ owner.care_of }}<br>
{% endif %}{{ owner.street }}<br>
{{ owner.postal }}<br>
{{ owner.country }}

This address is for legal mail only. To send a postcard, use the “Send postcard” button on the [homepage]({{ '/' | relative_url }}).
{% else %}
{{ owner.name }}<br>
Berlin, Germany
{% endif %}

## Contact

Email: [{{ site.social.email }}](mailto:{{ site.social.email }})

## Responsible for the content

{{ owner.name }}{% if complete %}, address as above{% endif %} (§ 18(2) MStV)

</div>
