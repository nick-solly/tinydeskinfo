# Terms

The words that the code, the tests and the documents use.

- **Concert:** a video with "tiny desk" in its title, after the tagger has given it a type. Visitors see
  only some types. For example, a clip or a talk is not shown.
- **Tag:** a genre, a vibe or an instrument from `src/lib/vocabulary.ts`. Its id is stored in the database.
- **Broad tag:** a tag that can have specific tags below it, such as "Keys". Genres and vibes
  have one level, so each of them is a broad tag without specific tags.
- **Vibe:** how the music of a concert feels, such as "Calm". It is not the genre, the subject of the
  lyrics or the reputation of the artist. The model gives a concert at most two vibes, and can give none. A
  person can add more.
- **Specific tag:** an instrument below a broad tag, such as "Piano" below "Keys". It implies its broad
  tag: a search for "Keys" also finds a concert with only "Piano".
- **Adds nothing:** a broad tag adds nothing beside one of its specific tags. The concert window does not
  show it, and the tagger does not store it. The tagger has one exception: a specific tag from an image
  does not remove a broad tag from the text, because image tags can be deleted later.
- **Lead vocals:** the tag "Vocals". The only broad tag that its specific tags do not imply, because
  backing vocals or a choir do not say whether there is a lead singer.
- **Source of a tag:** where it comes from: the text, an image, the knowledge of the model, or a person
  (`manual`). One tag can have several sources. If a person rejects a tag, it is not shown.
- **Favourite:** a concert that a visitor marked with the heart. The list of ids is only in the
  `localStorage` of their browser.
- **Suggestion:** a concert that is similar to the favourites of a visitor, and was not one of them when
  the visitor opened the favourites. The browser chooses it from genres, vibes and instruments, so
  the favourites do not leave the browser.
- **List from a link:** the concerts in a link that a visitor copied from their favourites. The ids are in
  the part of the URL after `#`, which browsers do not send to the server. They are not favourites until
  the visitor adds them.
- **Artist's website:** a site that the artist runs, or that is run for them. A page of a label, a shop, a
  venue or a social network is not one. A link is shown only after a check of the page, or if a person set
  it.
