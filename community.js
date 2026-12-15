(() => {
  const modal = document.getElementById("community-modal");
  const content = document.getElementById("community-content");
  const status = document.getElementById("community-status");
  const closeButton = document.getElementById("community-close");
  const tabs = Array.from(document.querySelectorAll("[data-community-page]"));
  const moderationTab = tabs.find((tab) => tab.dataset.communityPage === "moderation");
  const bugReportTab = tabs.find((tab) => tab.dataset.communityPage === "bug-report");
  const securityTab = tabs.find((tab) => tab.dataset.communityPage === "security");
  const adminTab = tabs.find((tab) => tab.dataset.communityPage === "admin");
  let client = null;
  let getUser = () => null;
  let isDiscordActivity = false;
  let getEditor = () => ({ name: "Untitled", objs: [] });
  let loadHostedLevel = () => false;
  let applyProfile = () => {};
  let openSignIn = () => {};
  let currentPage = "profile";
  let requestId = 0;

  function node(parent, tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined && text !== null) element.textContent = String(text);
    if (className) element.className = className;
    parent.appendChild(element);
    return element;
  }

  function button(parent, text, action, disabled) {
    const element = node(parent, "button", text);
    element.type = "button";
    element.disabled = Boolean(disabled);
    if (action) element.addEventListener("click", action);
    return element;
  }

  function setStatus(message) {
    status.textContent = message || "";
  }

  function inviteUrl(playerId) {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    if (playerId) url.searchParams.set("player", playerId);
    return url.href;
  }

  async function copyInviteLink(value, label) {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(value);
      setStatus(`${label} copied.`);
    } catch (error) {
      setStatus(error.message || `Could not copy the ${label.toLowerCase()}.`);
    }
  }

  function signedIn() {
    if (getUser()) return true;
    setStatus("Sign in to use player accounts and the economy.");
    const signIn = button(content, "Open Account", openSignIn);
    signIn.className = "community-action";
    return false;
  }

  function notifyFriendRequest(recipientId) {
    try {
      const config = window.GD_SUPABASE_CONFIG || {};
      const base = typeof config.apiBaseUrl === "string" ? config.apiBaseUrl.trim() : "";
      if (!base || !client) return;
      client.auth
        .getSession()
        .then(async ({ data }) => {
          const token = data && data.session && data.session.access_token;
          if (!token) return;
          const sender = getUser();
          const name = (sender && (sender.username || sender.name)) || "A player";
          await fetch(`${base}/api/send-push`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              userIds: [recipientId],
              title: "Neon Dash",
              body: `${name} sent you a friend request!`,
              url: "./?community=friends",
            }),
          });
        })
        .catch(() => {});
    } catch (e) {}
  }

  async function rpc(name, args) {
    if (!client) throw new Error("Community services are unavailable.");
    const publicMethods = new Set([
      "get_public_player_profile",
      "get_shop_items",
      "search_community_levels",
      "get_community_level",
    ]);
    if (!getUser() && !publicMethods.has(name)) throw new Error("Sign in to continue.");
    const { data, error } = await client.rpc(name, args || {});
    if (error) throw new Error(error.message || "Request failed.");
    return data;
  }

  function badgeList(parent, badges) {
    const row = node(parent, "div", undefined, "community-row");
    if (!badges || !badges.length) {
      node(row, "small", "No achievement badges yet.");
      return;
    }
    badges.forEach((badge) => {
      node(row, "span", `${badge.badge || "★"} ${badge.title || badge.id}`, "community-badge");
    });
  }

  function addSocialLink(parent, value) {
    if (!value) return;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" && url.protocol !== "http:") return;
      const link = node(parent, "a", "Social profile");
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    } catch (error) {
      console.warn("[community] Ignoring invalid social URL:", error);
    }
  }

  function profileCard(parent, profile) {
    const card = node(parent, "article", undefined, "community-card-row");
    const avatar = node(card, "span", undefined, "community-avatar");
    avatar.style.background = profile.gradient && profile.gradient.from && profile.gradient.to
      ? `linear-gradient(135deg, ${profile.gradient.from}, ${profile.gradient.to})`
      : profile.base_color || "#44ddff";
    avatar.style.boxShadow = `0 0 16px ${profile.effect && profile.effect.color ? profile.effect.color : profile.base_color || "#44ddff"}`;
    if (profile.skin === "circle") avatar.style.borderRadius = "50%";
    if (profile.skin === "diamond") {
      avatar.style.transform = "rotate(45deg) scale(0.78)";
      avatar.style.borderRadius = "4px";
    }
    const title = node(card, "h3", profile.username || "Player");
    title.style.color = profile.base_color || "#44ddff";
    node(
      card,
      "p",
      `${profile.online ? "Online now" : "Offline"} · Rank #${profile.rank || "—"} · ` +
        `${profile.progress || 0} progress · ${profile.orbs || 0} orbs`
    );
    node(
      card,
      "p",
      `Skin: ${profile.skin || "cube"} · Effect: ${
        profile.effect && profile.effect.style ? profile.effect.style : "none"
      } · Gradient: ${
        profile.gradient && profile.gradient.from
          ? `${profile.gradient.from} → ${profile.gradient.to}`
          : "none"
      } · Ship: ${
        profile.ship && profile.ship.style ? profile.ship.style : "default"
      } · Trail: ${profile.trail && profile.trail.style ? profile.trail.style : "default"}`
    );
    badgeList(card, profile.badges);
    addSocialLink(card, profile.social_url);
    return card;
  }

  function addFriendButton(parent, userId, friendshipData) {
    const user = getUser();
    if (!user || !userId || user.id === userId) return;
    const friends = friendshipData || {};
    if ((friends.friends || []).some((entry) => entry.user_id === userId)) {
      button(parent, "Friends", null, true);
      return;
    }
    const incoming = (friends.incoming || []).some((entry) => entry.user_id === userId);
    if ((friends.outgoing || []).some((entry) => entry.user_id === userId)) {
      button(parent, "Request sent", null, true);
      return;
    }
    button(parent, incoming ? "Accept friend request" : "Add friend", async (event) => {
      event.currentTarget.disabled = true;
      try {
        if (incoming) {
          await rpc("respond_friend_request", { p_requester_id: userId, p_accept: true });
        } else {
          await rpc("send_friend_request", { p_recipient_id: userId });
          notifyFriendRequest(userId);
        }
        await renderPage(incoming ? "friends" : currentPage);
        setStatus(incoming ? "Friend request accepted." : "Friend request sent.");
      } catch (error) {
        setStatus(error.message);
        event.currentTarget.disabled = false;
      }
    });
  }

  function addField(parent, labelText, type, value, maxLength) {
    const label = node(parent, "label", labelText);
    const input = node(label, "input");
    input.type = type;
    input.value = value || "";
    if (maxLength) input.maxLength = maxLength;
    return input;
  }

  function addSelect(parent, labelText, options, value) {
    const label = node(parent, "label", labelText);
    const select = node(label, "select");
    options.forEach((option) => {
      const entry = node(select, "option", option.label);
      entry.value = option.value;
      entry.selected = option.value === value;
    });
    return select;
  }

  function authNotice(message) {
    if (getUser()) return true;
    node(content, "p", message || "Sign in before creating a public profile or using the shop.");
    button(content, "Open Account", openSignIn);
    return false;
  }

  async function renderOwnProfile(request, notice) {
    content.replaceChildren();
    if (!authNotice()) return;
    setStatus("Loading your player profile…");
    const data = await rpc("get_my_player_data");
    if (request !== requestId) return;
    const profile = data.profile || {};
    const owned = Array.isArray(data.owned) ? data.owned : [];
    const items = await rpc("get_shop_items");
    if (request !== requestId) return;
    const allItems = Array.isArray(items) ? items : [];
    applyProfile(profile, allItems);
    const ownedItems = allItems.filter((item) => owned.includes(item.item_id));

    node(content, "p", `Orb balance: ${data.balance || 0}`);
    const cardResult = await client.rpc("get_public_player_profile", {
      p_user_id: getUser().id,
    });
    if (request !== requestId) return;
    if (!cardResult.error && cardResult.data) profileCard(content, cardResult.data);

    node(content, "h3", "Your public profile");
    node(content, "p", "Profiles are private by default. Only turn this on if you want to appear in search.");
    const form = node(content, "form");
    const username = addField(form, "Username (3–18 letters, numbers, underscores)", "text", profile.username, 18);
    username.required = true;
    username.pattern = "[A-Za-z0-9_]{3,18}";
    const skin = addSelect(
      form,
      "Skin",
      [
        { value: "cube", label: "Cube" },
        { value: "diamond", label: "Diamond" },
        { value: "circle", label: "Circle" },
      ],
      profile.skin || "cube"
    );
    const color = addField(form, "Skin color", "color", profile.base_color || "#00E5FF");
    const social = addField(form, "Social URL (optional)", "url", profile.social_url, 2048);
    const visibilityLabel = node(form, "label", "Show my profile in player search");
    const isPublic = node(visibilityLabel, "input");
    isPublic.type = "checkbox";
    isPublic.checked = Boolean(profile.is_public);
    const gradients = ownedItems
      .filter((item) => item.item_type === "gradient")
      .map((item) => ({ value: item.item_id, label: item.title }));
    gradients.unshift({ value: "", label: "No gradient" });
    const effects = ownedItems
      .filter((item) => item.item_type === "effect")
      .map((item) => ({ value: item.item_id, label: item.title }));
    effects.unshift({ value: "", label: "No effect" });
    const gradient = addSelect(form, "Owned skin gradient", gradients, profile.gradient_item || "");
    const effect = addSelect(form, "Owned profile effect", effects, profile.effect_item || "");
    const ships = ownedItems
      .filter((item) => item.item_type === "ship")
      .map((item) => ({ value: item.item_id, label: item.title }));
    ships.unshift({ value: "", label: "Default ship" });
    const trails = ownedItems
      .filter((item) => item.item_type === "trail")
      .map((item) => ({ value: item.item_id, label: item.title }));
    trails.unshift({ value: "", label: "Default trail" });
    const ship = addSelect(form, "Owned ship", ships, profile.ship_item || "");
    const trail = addSelect(form, "Owned trail", trails, profile.trail_item || "");
    const saveButton = button(form, "Save profile");
    saveButton.type = "submit";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      saveButton.disabled = true;
      try {
        const updated = await rpc("set_player_profile", {
          p_username: username.value.trim(),
          p_skin: skin.value,
          p_base_color: color.value,
          p_social_url: social.value.trim() || null,
          p_is_public: isPublic.checked,
          p_gradient_item: gradient.value || null,
          p_effect_item: effect.value || null,
          p_ship_item: ship.value || null,
          p_trail_item: trail.value || null,
        });
        applyProfile(updated.profile, allItems);
        await renderOwnProfile(request, "Profile saved.");
      } catch (error) {
        setStatus(error.message);
      } finally {
        saveButton.disabled = false;
      }
    });
    const invites = node(content, "section", undefined, "community-invites");
    node(invites, "h3", "Invite friends");
    node(invites, "p", "Share Neon Dash or invite someone to view your public profile.");
    if (
      window.location.protocol === "file:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1"
    ) {
      node(invites, "small", "Local links only work on this device; copy share links from the deployed game.");
    }
    const gameInvite = addField(invites, "Neon Dash link", "url", inviteUrl(), 2048);
    gameInvite.readOnly = true;
    button(invites, "Copy game link", () => copyInviteLink(gameInvite.value, "Game link"));
    const profileInvite = addField(
      invites,
      "Your profile link",
      "url",
      profile.is_public ? inviteUrl(getUser().id) : "",
      2048
    );
    profileInvite.readOnly = true;
    if (!profile.is_public) {
      node(invites, "small", "Save your profile as public before sharing this link.");
    }
    button(
      invites,
      "Copy profile link",
      () => copyInviteLink(profileInvite.value, "Profile link"),
      !profile.is_public
    );

    node(content, "h3", "Find players");
    const searchForm = node(content, "form");
    const query = addField(searchForm, "Search public usernames", "search", "", 32);
    query.minLength = 2;
    const searchButton = button(searchForm, "Search");
    searchButton.type = "submit";
    const results = node(content, "div");
    searchForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (query.value.trim().length < 2) {
        setStatus("Enter at least 2 characters.");
        return;
      }
      searchButton.disabled = true;
      results.replaceChildren();
      setStatus("Searching public profiles…");
      try {
        const [players, friendships] = await Promise.all([
          rpc("search_public_player_profiles", {
            p_query: query.value.trim(),
            p_limit: 20,
          }),
          rpc("get_my_friends"),
        ]);
        if (request !== requestId) return;
        if (!players.length) node(results, "p", "No public players found.");
        players.forEach((player) => {
          const row = node(results, "div", undefined, "community-card-row");
          node(
            row,
            "p",
            `${player.online ? "● Online" : "○ Offline"} · ${player.username} · ` +
              `rank #${player.rank || "—"} · ${player.progress || 0} progress`
          );
          button(row, "View profile", async () => {
            try {
              const profile = await rpc("get_public_player_profile", {
                p_user_id: player.user_id,
              });
              if (request !== requestId) return;
              if (!profile) {
                setStatus("That profile is private or unavailable.");
                return;
              }
              results.replaceChildren();
              button(results, "Back to results", () => searchButton.click());
              profileCard(results, profile);
              setStatus("");
            } catch (error) {
              setStatus(error.message);
            }
          });
          addFriendButton(row, player.user_id, friendships);
        });
        setStatus(`${players.length} public profile(s).`);
      } catch (error) {
        setStatus(error.message);
      } finally {
        searchButton.disabled = false;
      }
    });
    setStatus(notice || "");
  }

  async function renderFriends(request) {
    content.replaceChildren();
    if (!authNotice("Sign in to manage your friends.")) return;
    setStatus("Loading friends…");
    const data = await rpc("get_my_friends");
    if (request !== requestId) return;
    const sections = [
      { key: "incoming", title: "Friend requests", empty: "No incoming requests." },
      { key: "outgoing", title: "Sent requests", empty: "No pending sent requests." },
      { key: "friends", title: "Your friends", empty: "You haven't added any friends yet." },
    ];
    for (const section of sections) {
      node(content, "h3", section.title);
      const entries = Array.isArray(data[section.key]) ? data[section.key] : [];
      if (!entries.length) node(content, "p", section.empty);
      entries.forEach((entry) => {
        const row = node(content, "article", undefined, "community-card-row");
        const presence =
          section.key === "friends" ? (entry.online ? " · Online" : " · Offline") : "";
        node(row, "strong", `${entry.username || "Player"}${presence}`);
        if (section.key === "incoming") {
          button(row, "Accept", async (event) => {
            event.currentTarget.disabled = true;
            try {
              await rpc("respond_friend_request", {
                p_requester_id: entry.user_id,
                p_accept: true,
              });
              await renderPage("friends");
              setStatus("Friend request accepted.");
            } catch (error) {
              setStatus(error.message);
              event.currentTarget.disabled = false;
            }
          });
          button(row, "Decline", async (event) => {
            event.currentTarget.disabled = true;
            try {
              await rpc("respond_friend_request", {
                p_requester_id: entry.user_id,
                p_accept: false,
              });
              await renderPage("friends");
              setStatus("Friend request declined.");
            } catch (error) {
              setStatus(error.message);
              event.currentTarget.disabled = false;
            }
          });
        } else if (section.key === "outgoing") {
          button(row, "Cancel request", async (event) => {
            event.currentTarget.disabled = true;
            try {
              await rpc("cancel_friend_request", { p_recipient_id: entry.user_id });
              await renderPage("friends");
              setStatus("Friend request canceled.");
            } catch (error) {
              setStatus(error.message);
              event.currentTarget.disabled = false;
            }
          });
        } else {
          button(row, "Remove friend", async (event) => {
            if (!window.confirm(`Remove ${entry.username || "this player"} from your friends?`)) {
              return;
            }
            event.currentTarget.disabled = true;
            try {
              await rpc("remove_friend", { p_friend_id: entry.user_id });
              await renderPage("friends");
              setStatus("Friend removed.");
            } catch (error) {
              setStatus(error.message);
              event.currentTarget.disabled = false;
            }
          });
        }
      });
    }
    setStatus("");
  }

  async function renderPublicProfile(request, userId) {
    content.replaceChildren();
    setStatus("Loading shared profile…");
    const profile = await rpc("get_public_player_profile", { p_user_id: userId });
    if (request !== requestId) return;
    if (!profile) {
      node(content, "p", "This profile is private or no longer available.");
    } else {
      profileCard(content, profile);
      if (getUser() && profile.user_id !== getUser().id) {
        const friendships = await rpc("get_my_friends");
        if (request !== requestId) return;
        addFriendButton(content, profile.user_id, friendships);
      }
    }
    button(content, "Browse player profiles", () => renderPage("profile"));
    setStatus("");
  }

  async function renderAchievements(request) {
    content.replaceChildren();
    if (!authNotice()) return;
    node(
      content,
      "p",
      "Achievements require server-verified normal runs while signed in. Practice and editor runs do not count."
    );
    setStatus("Loading achievements…");
    const achievements = await rpc("get_achievements");
    if (request !== requestId) return;
    achievements.forEach((achievement) => {
      const row = node(content, "article", undefined, "community-card-row");
      node(
        row,
        "h3",
        `${achievement.unlocked ? achievement.badge : "◇"} ${achievement.title}`
      );
      node(row, "p", achievement.description);
      node(row, "small", achievement.unlocked ? "Unlocked" : "Not yet earned");
    });
    setStatus("");
  }

  async function renderShop(request, notice) {
    content.replaceChildren();
    if (!authNotice()) return;
    setStatus("Loading orb shop…");
    const [items, player] = await Promise.all([
      rpc("get_shop_items"),
      rpc("get_my_player_data"),
    ]);
    if (request !== requestId) return;
    const balance = node(content, "div", undefined, "community-shop-balance");
    node(balance, "small", "Your orb balance");
    node(balance, "strong", `${player.balance || 0} orbs`);

    const shopItems = Array.isArray(items) ? items : [];
    const grid = node(content, "div", undefined, "community-shop-grid");
    if (!shopItems.length) node(grid, "p", "No cosmetics are available right now.");
    shopItems.forEach((item) => {
      const row = node(grid, "article", undefined, "community-shop-card");
      const preview = node(row, "div", undefined, "community-item-preview");
      const itemData = item.item_data || {};
      if (item.item_type === "gradient") {
        const from = /^#[0-9a-f]{6}$/i.test(itemData.from || "") ? itemData.from : "#44ddff";
        const to = /^#[0-9a-f]{6}$/i.test(itemData.to || "") ? itemData.to : "#aa88ff";
        preview.style.background = `linear-gradient(135deg, ${from}, ${to})`;
        preview.classList.add("community-item-preview-gradient");
      } else {
        const color =
          itemData.style === "kunai" || itemData.style === "shuriken"
            ? "#ff643d"
            : /^#[0-9a-f]{6}$/i.test(itemData.color || "")
              ? itemData.color
              : "#44ddff";
        preview.style.setProperty("--item-color", color);
        preview.classList.add("community-item-preview-effect");
        const previewGlyphs = { spark: "✦", pulse: "●", power: "⚡", kunai: "🗡", shuriken: "✥" };
        if (item.item_type === "ship") preview.classList.add("community-item-preview-ship");
        if (item.item_type === "trail") preview.classList.add("community-item-preview-trail");
        node(preview, "span", previewGlyphs[itemData.style] || "●");
      }
      const itemLabels = {
        gradient: "SKIN GRADIENT",
        effect: "PROFILE EFFECT",
        ship: "SHIP SKIN",
        trail: "PLAYER TRAIL",
      };
      node(row, "small", itemLabels[item.item_type] || "COSMETIC");
      node(row, "h3", item.title);
      node(row, "span", `${item.price} orbs`, "community-shop-price");
      const owned = (player.owned || []).includes(item.item_id);
      button(row, owned ? "Owned" : "Buy", async (event) => {
        const buy = event.currentTarget;
        buy.disabled = true;
        try {
          const result = await rpc("purchase_shop_item", { p_item_id: item.item_id });
          if (result.ok) {
            await renderShop(request, result.message || "Purchase complete.");
          } else {
            setStatus(result.message || "Purchase failed.");
          }
        } catch (error) {
          setStatus(error.message);
        } finally {
          buy.disabled = false;
        }
      }, owned);
    });
    const promo = node(content, "section", undefined, "community-promo");
    node(promo, "h3", "Redeem a promo code");
    node(promo, "p", "Codes add orbs to your balance. Each code can be used once.");
    const form = node(promo, "form");
    const code = addField(form, "Enter a code you received", "text", "", 40);
    code.autocomplete = "off";
    code.spellcheck = false;
    code.required = true;
    const redeem = button(form, "Redeem");
    redeem.type = "submit";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      redeem.disabled = true;
      try {
        const result = await rpc("redeem_promo_code", { p_code: code.value.trim() });
        if (result.ok) {
          await renderShop(request, result.message || "Promo code redeemed.");
        } else {
          setStatus(result.message || "Promo code could not be redeemed.");
        }
      } catch (error) {
        setStatus(error.message);
      } finally {
        redeem.disabled = false;
      }
    });
    setStatus(notice || "");
  }

  async function renderLevels(request) {
    content.replaceChildren();
    node(content, "p", "Hosted levels are checked and size-limited on the server. Imported levels open in the editor for review.");
    const publish = button(content, "Publish current editor level", async () => {
      if (!signedIn()) return;
      const draft = getEditor();
      publish.disabled = true;
      setStatus("Validating and publishing level…");
      try {
        await rpc("publish_community_level", {
          p_name: draft.name,
          p_level_data: draft.objs,
          p_level_id: null,
        });
        setStatus("Level published.");
        await searchLevels("", request);
      } catch (error) {
        setStatus(error.message);
      } finally {
        publish.disabled = false;
      }
    });
    publish.className = "community-action";

    const form = node(content, "form");
    const query = addField(form, "Search hosted levels", "search", "", 40);
    const search = button(form, "Search");
    search.type = "submit";
    const results = node(content, "div");
    async function searchLevels(term, pageRequest) {
      setStatus("Loading hosted levels…");
      results.replaceChildren();
      try {
        const levels = await rpc("search_community_levels", {
          p_query: term,
          p_limit: 20,
        });
        if (pageRequest !== requestId) return;
        if (!levels.length) node(results, "p", "No hosted levels found.");
        levels.forEach((level) => {
          const row = node(results, "article", undefined, "community-card-row");
          node(row, "h3", level.name);
          node(row, "p", `By ${level.author} · ${level.object_count} objects`);
          button(row, "Load into editor", async () => {
            try {
              const full = await rpc("get_community_level", { p_level_id: level.level_id });
              if (pageRequest !== requestId) return;
              if (!full || !loadHostedLevel(full)) {
                setStatus("This level failed local validation.");
                return;
              }
              modal.hidden = true;
              setStatus("");
            } catch (error) {
              setStatus(error.message);
            }
          });
          if (getUser()) {
            button(row, "Report", async () => {
              const reason = window.prompt("Report reason: spam, abuse, unsafe, or other", "other");
              if (!["spam", "abuse", "unsafe", "other"].includes(reason)) return;
              try {
                const reported = await rpc("report_community_level", {
                  p_level_id: level.level_id,
                  p_reason: reason,
                });
                if (pageRequest !== requestId) return;
                setStatus(reported ? "Report sent for review." : "Level is unavailable.");
              } catch (error) {
                setStatus(error.message);
              }
            });
          }
        });
        setStatus(`${levels.length} hosted level(s).`);
      } catch (error) {
        setStatus(error.message);
      }
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      searchLevels(query.value.trim(), request);
    });
    await searchLevels("", request);
  }

  async function renderModeration(request) {
    content.replaceChildren();
    if (!authNotice()) return;
    node(content, "p", "Review reported hosted levels. Hiding removes a level from public browsing; restoring republishes it.");
    setStatus("Loading moderation queue…");
    const queue = await rpc("get_community_moderation_queue");
    if (request !== requestId) return;
    if (!queue.length) node(content, "p", "No unresolved reports.");
    queue.forEach((level) => {
      const row = node(content, "article", undefined, "community-card-row");
      node(row, "h3", level.name);
      node(row, "p", `By ${level.author} · ${level.object_count} objects · ${level.status}`);
      node(row, "p", `${level.reports.length} unresolved report(s): ${
        Array.from(new Set(level.reports.map((report) => report.reason))).join(", ")
      }`);
      button(
        row,
        level.status === "hidden" ? "Restore level" : "Hide level",
        async (event) => {
          const actionButton = event.currentTarget;
          actionButton.disabled = true;
          try {
            await rpc("moderate_community_level", {
              p_level_id: level.level_id,
              p_action: level.status === "hidden" ? "restore" : "hide",
            });
            setStatus(level.status === "hidden" ? "Level restored." : "Level hidden.");
            await renderModeration(request);
          } catch (error) {
            setStatus(error.message);
          } finally {
            actionButton.disabled = false;
          }
        }
      );
    });
    setStatus(`${queue.length} reported level(s) in queue.`);
  }

  async function renderBugReport(request) {
    content.replaceChildren();
    if (isDiscordActivity) {
      setStatus("Bug reporting is available on the website, not in Discord Activity.");
      return;
    }
    if (!authNotice("Sign in to submit a bug report.")) return;
    node(content, "p", "Report a game, editor, account, or interface issue. Please do not include passwords or private information.");
    const form = node(content, "form");
    const category = addSelect(form, "Category", [
      { value: "gameplay", label: "Gameplay" },
      { value: "editor", label: "Level editor" },
      { value: "account", label: "Account" },
      { value: "interface", label: "Interface" },
      { value: "other", label: "Other" },
    ], "gameplay");
    const title = addField(form, "Short title", "text", "", 100);
    title.required = true;
    title.minLength = 4;
    const detailsLabel = node(form, "label", "What happened? Include steps to reproduce.");
    const details = node(detailsLabel, "textarea");
    details.required = true;
    details.minLength = 20;
    details.maxLength = 4000;
    details.rows = 6;
    const submit = button(form, "Send report");
    submit.type = "submit";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await rpc("submit_bug_report", {
          p_category: category.value,
          p_title: title.value,
          p_details: details.value,
        });
        if (request !== requestId) return;
        form.reset();
        setStatus("Bug report sent. Thank you for helping improve Neon Dash.");
      } catch (error) {
        setStatus(error.message);
      } finally {
        submit.disabled = false;
      }
    });
    setStatus("");
  }

  async function renderSecurity(request) {
    content.replaceChildren();
    if (isDiscordActivity) {
      setStatus("Account security is available on the website, not in Discord Activity.");
      return;
    }
    if (!authNotice("Sign in to manage passkeys.")) return;
    node(content, "p", "Passkeys are experimental in Supabase Auth and require passkey authentication to be enabled for this project.");
    const register = button(content, "Add a passkey", async (event) => {
      event.currentTarget.disabled = true;
      try {
        const { data, error } = await client.auth.registerPasskey();
        if (error) throw error;
        setStatus(`Passkey added${data && data.friendly_name ? `: ${data.friendly_name}` : "."}`);
        await renderSecurity(request);
      } catch (error) {
        setStatus(error.message || "Could not register a passkey.");
      } finally {
        event.currentTarget.disabled = false;
      }
    });
    register.className = "community-action";

    try {
      const { data, error } = await client.auth.passkey.list();
      if (request !== requestId) return;
      if (error) throw error;
      const passkeys = Array.isArray(data) ? data : [];
      node(content, "h3", "Your passkeys");
      if (!passkeys.length) node(content, "p", "No passkeys registered yet.");
      passkeys.forEach((passkey) => {
        const row = node(content, "article", undefined, "community-card-row");
        node(row, "strong", passkey.friendly_name || "Passkey");
        node(row, "p", `Added ${new Date(passkey.created_at).toLocaleDateString()}`);
        button(row, "Remove", async (event) => {
          if (!window.confirm("Remove this passkey from your account?")) return;
          event.currentTarget.disabled = true;
          try {
            const result = await client.auth.passkey.delete({ passkeyId: passkey.id });
            if (result.error) throw result.error;
            setStatus("Passkey removed.");
            await renderSecurity(request);
          } catch (error) {
            setStatus(error.message || "Could not remove the passkey.");
          } finally {
            event.currentTarget.disabled = false;
          }
        });
      });
    } catch (error) {
      setStatus(error.message || "Could not load passkeys.");
    }
  }

  async function renderAdmin(request) {
    content.replaceChildren();
    if (isDiscordActivity) {
      setStatus("The admin panel is available on the website, not in Discord Activity.");
      return;
    }
    if (!authNotice("Sign in to access the admin panel.")) return;
    node(content, "p", "Admin tools are restricted to accounts on the community moderator allowlist.");
    setStatus("Loading admin tools…");
    const [reports, levels] = await Promise.all([
      rpc("get_bug_report_queue"),
      rpc("get_community_moderation_queue"),
    ]);
    if (request !== requestId) return;

    node(content, "h3", "Open bug reports");
    if (!reports.length) node(content, "p", "No open bug reports.");
    reports.forEach((report) => {
      const row = node(content, "article", undefined, "community-card-row");
      node(row, "small", `${report.category} · ${report.reporter} · ${new Date(report.created_at).toLocaleString()}`);
      node(row, "h3", report.title);
      node(row, "p", report.details);
      button(row, "Resolve report", async (event) => {
        event.currentTarget.disabled = true;
        try {
          const resolved = await rpc("resolve_bug_report", { p_report_id: report.report_id });
          setStatus(resolved ? "Report resolved." : "Report was already resolved.");
          await renderAdmin(request);
        } catch (error) {
          setStatus(error.message);
        } finally {
          event.currentTarget.disabled = false;
        }
      });
    });

    node(content, "h3", "Promo code generator");
    node(content, "p", "Generated codes are shown only once. The database stores their hashes, never the plaintext.");
    const form = node(content, "form");
    const amount = addField(form, "Orbs per redemption", "number", "200");
    amount.min = "1";
    amount.max = "1000000";
    amount.required = true;
    const maxUses = addField(form, "Maximum uses", "number", "1");
    maxUses.min = "1";
    maxUses.max = "1000000";
    maxUses.required = true;
    const expires = addField(form, "Expiry (optional)", "date", "");
    const generate = button(form, "Generate code");
    generate.type = "submit";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      generate.disabled = true;
      try {
        const result = await rpc("create_admin_promo_code", {
          p_orb_amount: Number(amount.value),
          p_max_uses: Number(maxUses.value),
          p_expires_at: expires.value ? new Date(`${expires.value}T23:59:59`).toISOString() : null,
        });
        if (request !== requestId) return;
        const issued = node(content, "article", undefined, "community-card-row");
        node(issued, "p", `${result.orb_amount} orbs · ${result.max_uses} use(s)`);
        node(issued, "code", result.code);
        button(issued, "Copy code", async () => {
          try {
            await navigator.clipboard.writeText(result.code);
            setStatus("Promo code copied.");
          } catch (error) {
            setStatus(error.message || "Could not copy the code.");
          }
        });
        setStatus("Code generated. Copy and save it now; it cannot be retrieved later.");
      } catch (error) {
        setStatus(error.message);
      } finally {
        generate.disabled = false;
      }
    });

    node(content, "h3", "Reported hosted levels");
    if (!levels.length) node(content, "p", "No unresolved community-level reports.");
    levels.forEach((level) => {
      const row = node(content, "article", undefined, "community-card-row");
      node(row, "strong", level.name);
      node(row, "p", `${level.reports.length} unresolved report(s) · ${level.status}`);
      button(row, level.status === "hidden" ? "Restore level" : "Hide level", async (event) => {
        event.currentTarget.disabled = true;
        try {
          await rpc("moderate_community_level", {
            p_level_id: level.level_id,
            p_action: level.status === "hidden" ? "restore" : "hide",
          });
          setStatus(level.status === "hidden" ? "Level restored." : "Level hidden.");
          await renderAdmin(request);
        } catch (error) {
          setStatus(error.message);
        } finally {
          event.currentTarget.disabled = false;
        }
      });
    });
    setStatus("");
  }

  async function renderPage(page, profileId) {
    currentPage = page;
    tabs.forEach((tab) => {
      if (tab.dataset.communityPage === page) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
    content.replaceChildren();
    const thisRequest = ++requestId;
    try {
      if (page === "profile" && profileId) await renderPublicProfile(thisRequest, profileId);
      else if (page === "profile") await renderOwnProfile(thisRequest);
      else if (page === "friends") await renderFriends(thisRequest);
      else if (page === "achievements") await renderAchievements(thisRequest);
      else if (page === "shop") await renderShop(thisRequest);
      else if (page === "levels") await renderLevels(thisRequest);
      else if (page === "moderation") await renderModeration(thisRequest);
      else if (page === "bug-report") await renderBugReport(thisRequest);
      else if (page === "security") await renderSecurity(thisRequest);
      else if (page === "admin") await renderAdmin(thisRequest);
    } catch (error) {
      if (thisRequest === requestId) setStatus(error.message);
    }
  }

  function close() {
    modal.hidden = true;
  }

  async function syncProfile() {
    if (!getUser()) return;
    const [player, catalog] = await Promise.all([
      rpc("get_my_player_data"),
      rpc("get_shop_items"),
    ]);
    applyProfile(player.profile || {}, Array.isArray(catalog) ? catalog : []);
  }

  function open(page, profileId) {
    modal.hidden = false;
    if (bugReportTab) bugReportTab.hidden = isDiscordActivity;
    if (securityTab) securityTab.hidden = isDiscordActivity;
    if (adminTab) adminTab.hidden = true;
    renderPage(page || currentPage, profileId);
    if (getUser()) {
      rpc("heartbeat_player").catch((error) => {
        console.warn("[community] Presence update failed:", error.message);
      });
      rpc("is_community_moderator").then((isModerator) => {
        moderationTab.hidden = !isModerator;
        if (adminTab) adminTab.hidden = !isModerator || isDiscordActivity;
        if (!isModerator && ["moderation", "admin"].includes(currentPage)) renderPage("profile");
      }).catch((error) => {
        moderationTab.hidden = true;
        if (adminTab) adminTab.hidden = true;
        console.warn("[community] Moderator check failed:", error.message);
      });
    } else {
      moderationTab.hidden = true;
      if (adminTab) adminTab.hidden = true;
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => renderPage(tab.dataset.communityPage));
  });
  closeButton.addEventListener("click", close);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) close();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) close();
  });
  window.setInterval(() => {
    if (getUser() && document.visibilityState === "visible") {
      rpc("heartbeat_player").catch((error) => {
        console.warn("[community] Presence update failed:", error.message);
      });
    }
  }, 30000);

  window.NDCommunity = {
    configure(options) {
      client = options.client;
      getUser = options.getUser;
      isDiscordActivity = Boolean(options.isDiscordActivity);
      getEditor = options.getEditor;
      loadHostedLevel = options.loadHostedLevel;
      applyProfile = options.applyProfile;
      openSignIn = options.openSignIn;
    },
    open,
    close,
    syncProfile,
    isOpen: () => !modal.hidden,
  };
})();
