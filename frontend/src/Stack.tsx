export default function Stack() {
  const face =
    "M-164 -9 -16 -90Q0 -98 16 -90L164 -9Q180 0 164 9L16 90Q0 98 -16 90L-164 9Q-180 0 -164 -9Z";
  return (
    <svg
      viewBox="-280 -240 560 480"
      role="img"
      aria-label="Layered software architecture blueprint"
    >
      <defs>
        {[
          ["#c4dfff", "#397bec", "#133783"],
          ["#508dff", "#1047cc", "#082370"],
          ["#fff", "#eef6ff", "#c6dfff"],
        ].map((colors, i) => (
          <linearGradient key={i} id={"g" + i} x2="0.4" y2="1">
            {colors.map((c, j) => (
              <stop key={c} offset={j / 2} stopColor={c} />
            ))}
          </linearGradient>
        ))}
        <linearGradient id="edge">
          <stop stopColor="#93c3ff" />
          <stop offset=".48" stopColor="#d8ecff" />
          <stop offset=".52" stopColor="#73a9fc" />
          <stop offset="1" stopColor="#326cd2" />
        </linearGradient>
        <pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse">
          <circle r="1.2" cx="4" cy="4" fill="#fff" />
        </pattern>
      </defs>
      <g stroke="#659bee" fill="none">
        {[-1, 1].map((s) => (
          <g key={s} transform={"scale(" + s + " 1)"}>
            {[-1, 1].map((t) => (
              <g key={t} transform={"scale(1 " + t + ")"}>
                <path
                  opacity=".65"
                  strokeDasharray="4 5"
                  d="M0 0L260 145M172 115V-115M0 220V0M0 207L242 74L0 -58"
                />
                <path d="M87 93L166 136H212L252 158M102 82L182 125H230M126 70L209 115H255" />
                {[
                  [252, 158],
                  [230, 125],
                  [255, 115],
                ].map(([x, y]) => (
                  <circle key={x} cx={x} cy={y} r="3" fill="white" />
                ))}
                <path d="M211 184h14m-7 -7v14M244 39h12m-6 -6v12" />
              </g>
            ))}
          </g>
        ))}
      </g>
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          transform={"translate(0 " + (80 - i * 81) + ")"}
          style={{ filter: "drop-shadow(0 18px 12px #1648ac36)" }}
        >
          <path d={face} transform="translate(0 16)" fill="#204fab" />
          <path
            d="M-172 0v16q0 5 8 9l148 81q16 8 32 0l148 -81q8 -4 8 -9V0Z"
            fill={i === 1 ? "#1038a6" : "url(#edge)"}
          />
          <path
            d={face}
            fill={"url(#g" + i + ")"}
            stroke="#fff"
            strokeWidth="1.6"
          />
          <path
            d={face}
            transform="scale(.89)"
            fill={i === 2 ? "none" : "url(#dots)"}
            opacity=".55"
            stroke={i === 2 ? "#82b2ff" : "white"}
          />
          {[0, 1, 2].map((j) => (
            <circle
              key={j}
              cx={121 + j * 10}
              cy={40 - j * 5.5}
              r="2.3"
              fill="white"
            />
          ))}
          {i === 2 && (
            <g
              transform="matrix(1 .54 -1 .54 0 0)"
              stroke="#165be1"
              strokeWidth="11"
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M-27 -23L-52 0 -27 23M27 -23L52 0 27 23M10 -36L-10 36" />
            </g>
          )}
        </g>
      ))}
    </svg>
  );
}
