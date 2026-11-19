# River Rush

---

# **Table of Contents**

# **Team Members/Status**

| **Name** | **Role (Example)** |
| --- | --- |
| @Delia Ramos (Deactivated)@Nádia Moreira  | Owner/Designer(s) |
| @Anastasia Kuprina (Deactivated)  | PM(s) |
| @Juha Niinistö (Deactivated) @Marc Estrada (Deactivated) @Maros Urbanec  | Engineer(s) |
| @Daniel Alcaraz Navarro@Matei Molner @Sergio Tomo @Rocío Rodríguez (Deactivated)  | Artist(s) |
| @Bethania Lanzaco (Deactivated)  | Analyst(s)\[Before adding a name, [check the feature owner slide.](https://docs.google.com/presentation/d/1mY1eOcQ6tIYIViUuSozrWCYttSAnOg5L50iWnQnRehk/edit#slide=id.g2033ed2d187_0_0)\] |

**Status**

* [x] Work in Progress
* [x] Reviewed
* [x] Approved and Ready for Production
* [x] Kick off
* [x] Production
* [x] Shipped/Live


| **Changelog** |
| --- |

* Created document, added goals and lean UX process.*

* Added screen flow, wireframes flow, mockups, animation mockups and FTUE flow.*

* Added references, beacon configurations and analytics.*

* Updated screen and wireframe flows.*

\* After feedback from the team, added new mockups, flows and technical details. Also added the event functionality details.*

\* Final screenshots and videos were added.*

# **Hypothesis**

“We believe that **\[introducing a streak-based competitive event with an engaging narrative, and adding a new scarcity element\],**

we can **\[increase the ARPDAU by at least 10%\]**

for **\[our target player persona, highly competitive players that has spent at least once\]**”

Pitch Deck [Here](https://docs.google.com/presentation/d/1Vgg2fsSm6Mr4BEMFpZVQn3LzzZskgfqRLb1Y55mVEzo/edit#slide=id.g785707c7a3_1_73) / Jira Ticket [Here](https://rovioentertainment.atlassian.net/browse/DRBL-7614) 

# **Players First Lean UX Process**

Following a collaborative lean UX process and using the double diamond method, we were able to define the problem and opportunities using the insights from our stakeholders and involving the team feedback since the initial stages of the design. 

Through discussions, forms, focus ideation and hypothesis prioritisation, we were able to answer many questions about the new feature before actually starting to wireframe a solution. This was extremely beneficial as it focused the solution based on the player and business needs discussed earlier, and many design decisions were made faster and clearer than usual.

During this process, a proto-persona was created.


Here the **UUD** for the design of our event:

### Useful Links

[ABDB Design Workflow 2023](https://docs.google.com/presentation/d/1QbEEdP-cN-G-UAayRhzy4SxJaIe1iNXF-LU-27KKd10/edit#slide=id.g785707c7a3_1_73)

[Creative Process and Pitch Brief](https://docs.google.com/presentation/d/15PdGA2n3FWa8bJx9xQWuRhsnTkV8BeFSuMFKJ9V6hYg/edit#slide=id.g2a111457ff3_0_0)


# **Goals**

### **WHAT **** **

*A new event based on win streak, but with a different experience from what we have in the game so far, novelty! scarcity & narrative*


### **WHY **** **

***Why is this good for the Business?***

*We need more events in the calendar that provides novelty, win-streak is a proven hypothesis when it comes to high performing events, so we are not being .*

- **Monetisation**: Event based on win streak, a proven feature that engages and monetises
- **Retention & Engagement: **the rounds structure and escalating rewards can engage players to come more often to the game and continue playing over time.


***Why is this good for Players?***

- **Fresh and infinite content**: opportunity to experience something new
- **Scarcity & Agency: **possibility to choose their preferred rewards reg their finishing position
- **Progressive Challenge: **that** **prevents monotony** **and offers high stakes experience
- **Fun & Intuitive Narrative: **that makes understanding the gameplay easy, intuitive as well as entertaining and **fun.**

# **Feature Breakdown**

| ## **Flow** | ## **Wireframes** | ## **Final Mockups** |
| --- | --- | --- |
| **Basic Behaviour** - *Player sees the event screen and a new round starts;* - *Player sees an X amount of players (other avatars) with them in the first step of the round and they start at the same time;* - ***Player wins a level**;*     - *Player moves to the next stone;*     - *Player reaches the reward stone;*     - *Player chooses their reward - **Scarcity Element**:*         - *The scarcity element comes into play with the **availability of rewards**. If a player is the first to reach a reward stone, they have access to the entire pool of rewards so they can choose their preferred reward.*         - *Subsequent players can only choose from what remains after earlier players have made their selections.*         - *First come, first serve system: The system operates on a "first come, first served" basis, meaning the order in which players arrive at the reward stone determines their priority in selecting rewards.*     - *Animation of a new round starts;*         - *New players are there.* - ***Player fails a level**;*     - *Player falls into the river;*     - *Player loses its progression;*     - *Player starts the **same round** with **new players**;*     - *Animation of a the same round starts;*         - *New players are there.* - *During their journey, players can see variable rewards in the map. If they're the first one to arrive in that stone, they'll automatically get the reward.* |  |  |
| **Welcome Screen** - **UI Elements:**     - Pop Up     - Event Title     - Image **representative** of the event that ideally shows its value proposition (to catch player's attention & interest)         - Adventure in the jungle & choosing rewards are the main components here     - Text/copy highlighting main benefit (convince players to engage)         - Placeholder copy: "Jump across the river and reach the final stone and choose your rewards before others"     - CTA button - **Final Texts**     - **Title**: River Rush     - **Body**: Be the first to cross the river to grab the best prize!     - **CTA**: Join |  |  |
| **Tutorial Screen** - UI Elements:     - Whole Screen, dark background     - Event Title     - 1st. step at the top indicating main benefit/goal of the event         - Visuals + Text         - Placeholder copy: "Be the fastest and **choose** the best prize!"     - 2 possible casuistic below: win or fail a level with their consequences           - Visuals + Text         - Placeholder copy win: "**Win** a level to jump to the next stone"         - Placeholder copy fail: "**Fail** and you'll fall and restart the round" - **Final Texts**     - **Title**: River Rush     - **Body 1:** Be the first across to choose the best prize!     - **Body 2**: Win levels to hop forward     - **Body 3:** Failing a level restarts the round |  |  |
| **Main Event Screen and Event Badge in Meta Screen** - **Design Goals & UX:**     - Simple & Intuitive design     - Players understand at a glance what they need to do and the benefit of it     - The **UI is clean and is focused and highlights what is important for the players**:         - The path of **stones** → Player's task         - The final goal or **prizes** → Player's reward/benefit         - The danger of falling/failing to evoke an "I don't want to fall" feeling → "If I fall, the crocodiles will get me and I'll fail"  For inspiration, take as example Lava Quest main screen UI → Crocodiles          - The competitor's avatars, to evoke a Rush and FOMO feeling → "I must be faster than my competitors to choose my rewards"         - Some decorations to make it look "Dreamblasty" at the artist's discretion but balancing the amount of elements so the UI does not look crowded/noisy - **UI Elements:**     - Info button     - X button     - Event Tittle + Timer attached to it     - Round number banner at the top left of the screen         - Ideally, we can customized the colour of this banner to indicate the round's difficulty         - Progress of the round attached below     - UI element (dynamic arrows) that visually depicts the function of scrolling up and down to access to the Rewards view when they are not visible in the screen     - Player's avatar that is visually identifiable from the other ones     - Pin level |  |  |
| **OOM** - UI Elements:     - Pop Up containing:         - X button         - OOM Tittle         - First Try badge if applicable         - **Copy**/text that evokes FOMO → "I don't want to lose my progress"             - Placeholder copy: "**Keep playing** or your progress in River Rush will be lost!"         - **Visual** depicting the current amount of tokens won going to 0         - **Animation** of player's avatar falling - **Final Texts**     - **Title**: Continue?     - **Body**: If you leave now, you'll lose all your progress in River Rush! ** ** |  |  |
| **Rewards picking Pop Up** - UI Elements:     - Pop Up or Overlay containing:         - All the rewards by chunks, in a grid format         - The UI clearly convey the ones that are still available for the players as well as the ones that are not         - Claim button is inactive until the player choose a reward             - Placeholder copy: "Pick your Reward" - **Final Texts**     - **Title**: Choose your reward     - **CTA**: Claim ** ** |  |  |
| **Rewards Taken Feedback** - Rewards Selection: visual feedback of the player's avatars who already took the rewards - Event Screen Tooltip     - If the player taps o the rewards taken in the event screen, a tooltip will pop up informing tat someone already took that prize.     - **Final Texts**         - **Tooltip Body**: \[Player's name\] has already claimed this prize ** ** |  |  |
| **Rewards Taken Feedback** - Rewards Selection: visual feedback of the player's avatars who already took the rewards - Event Screen Tooltip     - If the player taps o the rewards taken in the event screen, a tooltip will pop up informing tat someone already took that prize.     - **Final Texts**         - **Tooltip Body**: \[Player's name\] has already claimed this prize ** ** |  |  |
| **Prelevel Token Feedback** - UI Elements:     - Token represented by a crocodile     - Number "1" below to convey that **the level will grant one token** ** ** |  |  |
| **Postlevel Token Feedback** - UI Elements:     - Post Level Pop Up that shows:         - "+1" cool animation flying to the current amount of tokens         - The current amount of tokens corresponds to the number of levels won so far by the player             - Same visualisation than in the event badge on meta screen, so players can make an easy correlation and understand this feedback         - The "+1" is added to the current amount that turns into the new amount like in the example attached. ** ** |  |  |
|  **Postlevel Winning Animation** - Sequence normal progression:     1. Post Level Pop Up token feedback     2. Player taps on "Awesome" button     3. **Animation of the avatar moving from one platform to the next one is shown**         1. **No token animation flying on meta screen**     4. The progress on the round label badge in the event screen is updated     5. Player can play the next level or reach the final platform - Sequence reaching the goal:     1. Player wins the last level     2. Post Level Pop Up token feedback     3. Player taps on "Awesome" button     4. **Animation of the avatar moving** **“slowly” to the last platform**     5. **Whole screen overlay of Red showing many rewards with a message on top plus a CTA**         1. **Note: **The CTA can also be an overlay text on the screen if we want to see how other approaches feel - **Final Texts**     - **Header**: You made it!     - **CTA**: Choose Rewards |  |  |
|  **Postlevel Losing Animation** - Sequence:     1. OOM Post Level Pop Up      2. Player fails      3. **Animation of the avatar falling from the platform into the river is shown**         1. **Crocodiles approach and Red saves the player's avatar**     4. The player is taken back to the starting point, or first platform |  |  |

# **FTUE, Flows and Wireframes/Mockups**

The flows and mockups below are not a final version they are an approximate version to serve as a simplified representation of flow's layout and structure. Before starting to create any final visual asset, please sync with the designers Nádia and Delia.

## FTUE


### Winning a level/finishing a round


### Losing a level/Restarting the round

### OOM Wireframe  
  
  

## Screen Flow

## Mockups

 Welcome Screen

> ~~(screen with a high amount of levels required - rewards are visible at all times).~~ This was discarded during the production phase, as it was making the screen too busy and hard to understand. A button was added in the right top corner to rapid scroll the screen to the rewards. Once there, another arrow was added to move the screen back to player's current position.

## Animations

Please note the event name is incorrect in these, but they still work as a reference

### Jumping to another stone

### Choosing rewards and starting a new round

### Falling and starting the same round

# **Edge Cases**

## Case 1

Two players reaching the rewards at the same time/a player reaching the rewards stone while another is still selecting their reward

- Since server only knows what was the player's choice AFTER claiming the reward, in this cases it's possible that two players select the same reward.
- In this case, remaining players will have one extra reward to choose from.
    - This can be perceived as a variable reward so it might benefit the results.

# **References**

*Focus Ideation Session*

[*https://miro.com/app/board/uXjVNQn10ac=/*](https://miro.com/app/board/uXjVNQn10ac=/)

***Royal Match's Lava Quest***

# **Analytics**

*The following points need to be tracked:*

- Amount of rounds started;
- Amount of rounds finished;
- When players have failed (which round and which platform they were);
- Rewards selected - including options that weren't available at the time (previously selected by others);
- Levels won in a row (maximum reached);
- Extra moves purchases during the event;
- Other purchases during the event.
- Are players tapping on other player's avatars?

# **Offline Behaviour**

- *Player is offline before opening the app: no event badge is shown, nor any screen related to the event;*
- *Player is offline while playing a level: they see the token in "level complete" screen, but they don't see the animation or move forward in the event;*
- *Player is offline while selecting their reward: they select their reward, but server might consider that the reward is still available.*
- *Do we need to design an off line pop up? → No, the game triggers an overlay message indicating there is no connection*

# **Ghosts Opponents**

In case that a player starts a round and there are no other players available to do the matchmaking, we will make use of ghosts which reproduce real player behavior.

For more details check the following deck: 

# **Beacon Configurations**

*The following points need to be configurable in beacon:*

- Duration of the event (timer);
- Number of rounds;
    - Will we cycle rounds after all are completed? *(Yes/no)*;
        - If "no", then we need a *really* big list of rounds - player's shouldn't "finish" the event.
- Level requirements for each round (how many levels need to be won in a row to complete the round);
- Rewards for each round;
    - Possibility to have multiple sets of rewards, to segment players based on engagement/spending;
- Showing variable rewards or not (*on/off*). \[nice to have\]
- Ghost selected for each round:
    - Easy = 1
    - Medium = 1
    - Hard = 1
    - Extreme = 1
    - Any = 0 (pick's a random ghost independently of their skillPrecentile)

### Beacon configuration variables:

**groupSize**: Number of players competing in a group, needs to be 5 always

**groupMaxFillTimeMinutes**: How long will group wait for new players

**cycleRounds**: Will rounds be repeated after player has reached last round. This should be true since client does not currently end the event after all rounds have been completed. After last round player will return to the round that has loopbackPoint set as true.

**rounds**: list of round data

**levels**: How many levels player needs to win to complete the round, do not use values smaller than 6 since layout of rocks will break when there are not enough rocks

**loopbackPoint**: Set to true for the round where reusing round data should start after completing all rounds

**rewardCandidates**: List of reward sets for players to choose from after completing a round. By default there should be 5 reward sets (one for each competitor), but event works also with just 3 reward sets, in this case players lose the round after there are no more rewards left for them to claim.

**botsEnabled**: Does server fill empty competitor slots with bots.

**botDefinitionAssetTag**, **botDefinitionFile **& **desiredBotCounts**: Bot configuration

**optInEnabled**: (Added in 1.74) Is player required to opt in into the rounds or is joining automatic

# **Technical Details**

*Developers to add here the technical details regarding the event (matchmaking based in Flash Race, waiting time, etc).*

# **Q&A**

*Write down all the tricky questions that came up during the planning and during the development. Also, remember to write down the answers. This way you can come back to the document and find the answer to a tricky question you solved half a year ago.*

### *How would the matchmaking work after I finish a round? Will I need to wait for players to be able to play a level and move on?*

*Matchmaking will take from 30-45 seconds (as it is in Chuck's Flash Race). Before the matchmaking finishes, we can show dummy/fake players in the event screen, while the new round animation is running. After this, player will be sent to meta screen, where they'll see animations from other events (SP, simultaneous events). If they want to play a level they can. By the time they're done, the actual competitors will be seen in the event screen. *

### ***How many opponents there are in each River Rush rounds? (and is it configurable?)***

*After discussions in slack, we decided to go with **5 players per round**. This is **not going to be configurable**. The numbers of players need to be small to guarantee good readability and enhance the competition feeling, especially since players get to choose their rewards. Speaking of which, we will give rewards based on the amount of players in the round. So, more players, will mean more rewards to be given. For these reasons, we decided to have 5 players in all rounds.*

# **Future Improvements**

Main screen:

- Animation: bounce the "got to the rewards" arrow whenever an opponent claims a reward. "Go to the rewards to see what has changed".

# **Feature Screenshots**
