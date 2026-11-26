/* MMM-TapoCamera - live view of a TP-Link Tapo camera (C560WS etc.) via RTSP */
Module.register("MMM-TapoCamera", {
	defaults: {
		id: "cam1", // unique per camera if you add more than one
		header: "",
		label: "", // small caption on the video, e.g. "Front door"
		ip: "", // camera IP address
		username: "", // Tapo app > Camera Settings > Advanced > Camera Account
		password: "",
		stream: "stream2", // "stream2" = low quality (recommended for a Pi), "stream1" = 2K
		rtspUrl: "", // full custom URL instead of ip/username/password
		width: 640, // pixel width of the stream sent to the mirror
		displayWidth: "100%", // CSS width of the video in the module, e.g. "480px"
		fps: 10,
		quality: 5, // JPEG quality: 2 (best) .. 31 (worst)
		idleTimeout: 10, // seconds to keep ffmpeg running after the last viewer leaves
		ffmpegPath: "ffmpeg",
		retryDelay: 5 // seconds before reconnecting after an error
	},

	getStyles() {
		return ["MMM-TapoCamera.css"];
	},

	start() {
		this.wrapper = null;
		this.sendSocketNotification("TAPO_CONFIG", this.config);
	},

	streamUrl() {
		return `/MMM-TapoCamera/${this.config.id}.mjpg?t=${Date.now()}`;
	},

	socketNotificationReceived(notification, payload) {
		if (notification === "TAPO_ERROR" && payload.id === this.config.id) {
			this.setStatus(payload.message);
		}
	},

	setStatus(text) {
		if (!this.status) return;
		this.status.textContent = text || "";
		this.status.style.display = text ? "" : "none";
	},

	connect() {
		clearTimeout(this.retryTimer);
		this.setStatus("Connecting…");
		this.img.src = this.streamUrl();
	},

	getHeader() {
		return this.config.header;
	},

	getDom() {
		if (this.wrapper) return this.wrapper;
		const c = this.config;
		const wrapper = document.createElement("div");
		wrapper.className = "tapo";
		wrapper.style.width = c.displayWidth;

		this.img = document.createElement("img");
		this.img.className = "tapo-video";
		this.img.alt = "";
		this.img.onload = () => this.setStatus("");
		this.img.onerror = () => {
			this.setStatus("Camera offline – retrying…");
			this.retryTimer = setTimeout(() => this.connect(), c.retryDelay * 1000);
		};

		this.status = document.createElement("div");
		this.status.className = "tapo-status dimmed small";

		wrapper.append(this.img, this.status);

		if (c.label) {
			const label = document.createElement("div");
			label.className = "tapo-label";
			label.innerHTML = `<span class="tapo-dot"></span>${c.label}`;
			wrapper.appendChild(label);
		}

		this.wrapper = wrapper;
		this.connect();
		return wrapper;
	},

	// when the page/module is hidden, close the stream so ffmpeg can stop
	suspend() {
		clearTimeout(this.retryTimer);
		if (this.img) this.img.removeAttribute("src");
	},

	resume() {
		if (this.img) this.connect();
	}
});
