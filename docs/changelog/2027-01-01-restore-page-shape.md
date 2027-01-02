# Squeezed pages are stretched back automatically

**Why.** The image model sometimes returns a 2:1 spread as 16:9 with the whole approved scene, child included, squeezed into it. That is within the shape check's tolerance, so the book printed it: trimmed top and bottom, and everything 11% too narrow. Seen on page 2 of the superhero samples.

**What.** After each page is drawn, its shape is compared with the approved scene. If it is off by 2% to 15%, two small thumbnails decide whether the scene was squeezed or the model painted extra scenery. Only a squeezed page is changed. Applies to Studio orders, avatar tests and the Store's previews.

**Not changed.** No extra AI calls, no stricter checks or retries, covers untouched, Gelato settings untouched.

**Undo.** Revert this commit.
